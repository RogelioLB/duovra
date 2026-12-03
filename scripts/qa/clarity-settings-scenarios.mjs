import assert from 'node:assert/strict';

/** App real con identidades y transporte simulados; ninguna autenticación ni consulta de proveedor. */
export async function settingsScenarios(page, check) {
  const origin = new URL(page.url()).origin;
  for (const locale of ['es', 'en']) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${origin}/?mock`);
    await page.waitForSelector('.composer-input');
    await page.waitForFunction(async () => (await import('/src/state/store.ts')).useStore.getState().ready);
    await page.evaluate(async (locale) => {
      const { useStore } = await import('/src/state/store.ts');
      const { useQuota } = await import('/src/state/quota.ts');
      const { api } = await import('/src/lib/ipc.ts');
      const { setLocale } = await import('/src/i18n/index.ts');
      setLocale(locale);
      const calls = [];
      window.phase3Settings = { calls, finishSetting: null, failNext: false };
      api.setSetting = async (key, value) => {
        calls.push({ key, value });
        if (key !== 'accounts.active.codex') return;
        if (window.phase3Settings.failNext) {
          window.phase3Settings.failNext = false;
          throw new Error('Fallo de persistencia simulado');
        }
        return new Promise((resolve) => { window.phase3Settings.finishSetting = resolve; });
      };
      api.codexRateLimits = async (id) => ({ primary: { usedPercent: id === 'phase3-work' ? 10.5 : 74.5, windowDurationMins: 300, resetsAt: null } });
      api.agentAccount = async (agent, id) => agent === 'codex'
        ? { account: { type: 'chatgpt', email: id === 'phase3-work' ? 'work@example.test' : 'default@example.test', planType: 'plus' } }
        : { status: { loggedIn: true, email: 'claude@example.test' } };
      useQuota.setState((s) => ({ codex: { ...s.codex, accountId: null, loading: false, error: null, receivedAt: Date.now(), data: { primary: { usedPercent: 74.5, windowDurationMins: 300 } } } }));
      useStore.setState((s) => ({
        accounts: [{ id: 'phase3-work', agent: 'codex', label: 'Trabajo', configDir: 'C:/phase3/accounts/work', createdAt: 0 }],
        settings: { ...s.settings, 'accounts.active.codex': null }, accountChanges: {},
      }));
      useStore.getState().setView('settings', 'accounts');
    }, locale);
    const codex = page.locator('.settings-group').filter({ has: page.locator('h3.settings-group-title', { hasText: /^Codex$/ }) });
    const alternative = codex.getByRole('button', { name: locale === 'es' ? 'Activar cuenta «Trabajo»' : 'Activate account “Trabajo”', exact: true });
    await codex.locator('.account-management > summary').click();
    await alternative.waitFor();

    await check(`U23 cuota fraccionaria coherente Ajustes y Halo ${locale}`, async () => {
      const remaining = await codex.locator('.settings-quota-row strong').innerText();
      const used = await codex.locator('.settings-quota-row > div:last-child').innerText();
      assert.match(remaining, locale === 'es' ? /25,5 % restante/ : /25.5 % left/);
      assert.match(used, locale === 'es' ? /74,5 % usado/ : /74.5 % used/);
      const haloLabel = await page.locator('.halo-orb[data-agent="codex"]').getAttribute('aria-label');
      assert.ok(haloLabel.includes(remaining));
      assert.equal(await codex.locator('[role="meter"]').getAttribute('aria-valuenow'), '25.5');
      return { remaining, used, haloLabel, meter: 25.5 };
    });

    await check(`U30 acciones de cuenta, teclado, foco e identidad de cuota ${locale}`, async () => {
      assert.equal(await codex.locator('[role="radio"]').count(), 0);
      await alternative.focus();
      await page.keyboard.press('Tab');
      assert.equal(await codex.getByRole('button', { name: locale === 'es' ? 'Quitar Trabajo' : 'Remove Trabajo', exact: true }).evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press('Shift+Tab');
      assert.equal(await alternative.evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => !!window.phase3Settings.finishSetting);
      assert.equal(await alternative.isDisabled(), true);
      assert.equal(await codex.locator('.settings-quota-row').count(), 0);
      assert.doesNotMatch(await page.locator('.halo-orb[data-agent="codex"]').getAttribute('aria-label'), /25[,.]5/);
      await page.evaluate(() => { window.phase3Settings.finishSetting(); window.phase3Settings.finishSetting = null; });
      await page.waitForFunction(() => document.activeElement?.classList.contains('account-active') && document.activeElement.textContent.includes('Trabajo'));
      assert.equal(await codex.locator('.account-active-identity strong').innerText(), 'Trabajo');
      assert.equal(await alternative.count(), 0);
      await codex.getByText('work@example.test', { exact: false }).waitFor();
      const remaining = codex.locator('.settings-quota-row strong');
      await remaining.filter({ hasText: locale === 'es' ? '89,5 % restante' : '89.5 % left' }).waitFor();
      const defaultAction = codex.getByRole('button', { name: locale === 'es' ? 'Activar cuenta «Configuración predeterminada del usuario»' : 'Activate account “User default configuration”', exact: true });
      await defaultAction.focus();
      await page.keyboard.press('Space');
      await page.waitForFunction(() => !!window.phase3Settings.finishSetting);
      await page.evaluate(() => { window.phase3Settings.finishSetting(); window.phase3Settings.finishSetting = null; });
      await page.waitForFunction(() => document.activeElement?.classList.contains('account-active') && !document.activeElement.textContent.includes('Trabajo'));
      await alternative.waitFor();
      await remaining.filter({ hasText: locale === 'es' ? '25,5 % restante' : '25.5 % left' }).waitFor();
      const activeLabel = await codex.locator('.account-active').getAttribute('aria-label');
      const settings = await page.evaluate(() => window.phase3Settings.calls.filter((c) => c.key === 'accounts.active.codex'));
      assert.deepEqual(settings.map((c) => c.value), ['phase3-work', null]);
      return { keyboard: ['Tab', 'Shift+Tab', 'Enter', 'Space'], activeLabel, focusRestoredToSummary: true, providerCalls: 0, persistedMock: settings };
    });

    await check(`U30 fallo de activación conserva cuenta y cuota ${locale}`, async () => {
      await page.evaluate(() => { window.phase3Settings.failNext = true; });
      await alternative.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(async () => {
        const { useStore } = await import('/src/state/store.ts');
        return window.phase3Settings.calls.filter((c) => c.key === 'accounts.active.codex').length === 3 && !useStore.getState().accountChanges.codex;
      });
      await page.waitForFunction(() => !document.querySelector('.account-option button[disabled]'));
      assert.equal(await alternative.isEnabled(), true);
      assert.notEqual(await codex.locator('.account-active-identity strong').innerText(), 'Trabajo');
      assert.match(await codex.locator('.settings-quota-row strong').innerText(), /25[,.]5/);
      assert.equal(await page.evaluate(async () => (await import('/src/state/store.ts')).useStore.getState().settings['accounts.active.codex']), null);
      return { recovered: true, activeAccount: 'default', quotaKept: 25.5 };
    });
  }
}
