import assert from 'node:assert/strict';

/** Escenarios exclusivamente frontend: App real con el transporte de desarrollo simulado. */
export async function identityScenarios(page, check) {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/?mock`);
  await page.waitForSelector('.composer-input');
  await page.waitForFunction(async () => (await import('/src/state/store.ts')).useStore.getState().ready);
  const sizes = [{ width: 1366, height: 768 }, { width: 1024, height: 640 }, { width: 760, height: 520 }];
  const branch = 'feat/clarity-refinement-rama-deliberadamente-muy-extensa-para-comprobar-el-proyecto';
  const title = 'Conversación con un título deliberadamente muy extenso para verificar la prioridad del proyecto activo';
  const model = 'Modelo de prueba local con nombre excepcionalmente largo para la regresión geométrica';

  for (const locale of ['es', 'en']) {
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.evaluate(async ({ locale, branch, title, model }) => {
        const { useStore } = await import('/src/state/store.ts');
        const { setLocale } = await import('/src/i18n/index.ts');
        setLocale(locale);
        useStore.setState((s) => ({
          activeProjectId: 'p1', activeConversationId: 'c1', activeWorktreeId: 'w1', view: 'chat',
          settingsOpen: false, panel: { ...s.panel, open: false, tabs: [], active: null },
          projects: s.projects.map((p) => p.id === 'p1' ? { ...p, name: 'Demo' } : p),
          conversations: s.conversations.map((c) => c.id === 'c1' ? { ...c, title, worktreeId: 'w1' } : c),
          worktrees: s.worktrees.map((w) => w.id === 'w1' ? { ...w, branch } : w),
          prefs: { ...s.prefs, c1: { agent: 'codex', model: 'geometry-local', effort: 'high' } },
          catalogs: { ...s.catalogs, codex: { source: 'fixture local', models: [{ id: 'geometry-local', label: model, efforts: ['high'], defaultEffort: 'high', isDefault: true }] } },
        }));
      }, { locale, branch, title, model });
      await page.waitForFunction(() => document.querySelector('.capsule-project')?.textContent === 'Demo');

      await check(`U25 proyecto corto y rama/hilo extensos ${locale} ${size.width}`, async () => {
        const geometry = await page.evaluate(() => {
          const project = document.querySelector('.capsule-project');
          const capsule = document.querySelector('.title-capsule');
          const thread = document.querySelector('.capsule-thread');
          const space = document.querySelector('.capsule-space');
          const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, right: r.right }; };
          const beforeStyle = document.createElement('style');
          beforeStyle.textContent = '.capsule-project { flex: 1 1 auto !important; } .capsule-space { flex: 0 1 auto !important; } .capsule-thread { flex: 0 2 auto !important; }';
          document.head.append(beforeStyle);
          const before = { project: rect(project), capsule: rect(capsule), clipped: project.scrollWidth > project.clientWidth };
          beforeStyle.remove();
          return { before, after: { project: rect(project), capsule: rect(capsule), clipped: project.scrollWidth > project.clientWidth,
            thread: rect(thread), space: rect(space), label: capsule.getAttribute('aria-label'),
            leading: rect(document.querySelector('.titlebar-leading')), trailing: rect(document.querySelector('.titlebar-trailing')) } };
        });
        assert.equal(geometry.after.clipped, false, 'Demo debe mostrarse completo');
        assert.ok(geometry.after.capsule.x >= geometry.after.leading.right, 'La cápsula debe respetar la marca');
        assert.ok(geometry.after.capsule.right <= geometry.after.trailing.x, 'La cápsula debe respetar controles de ventana');
        assert.ok(geometry.after.capsule.width <= 560.1);
        assert.ok(geometry.after.label.includes(branch), 'La rama efectiva completa sigue accesible');
        return geometry;
      });

      await check(`X07/X09 Agente/Modelo independientes ${locale} ${size.width}`, async () => {
        const agent = page.locator('.agent-btn');
        const modelButton = page.locator('.model-btn');
        const a = await agent.boundingBox();
        const m = await modelButton.boundingBox();
        assert.ok(a && m);
        const gap = m.x - (a.x + a.width);
        assert.ok(gap >= -0.01, `Solapamiento de ${-gap}px`);
        // Los bordes que antes se solapaban deben abrir exclusivamente su propio selector.
        await agent.click({ position: { x: a.width - 0.5, y: a.height / 2 } });
        assert.equal(await agent.getAttribute('aria-expanded'), 'true');
        assert.equal(await modelButton.getAttribute('aria-expanded'), 'false');
        await page.keyboard.press('Escape');
        await modelButton.click({ position: { x: 0.5, y: m.height / 2 } });
        assert.equal(await modelButton.getAttribute('aria-expanded'), 'true');
        assert.equal(await agent.getAttribute('aria-expanded'), 'false');
        await page.keyboard.press('Escape');
        return { agent: a, model: m, gap, longModel: await modelButton.getAttribute('aria-label') };
      });

      await check(`U25 proyecto excepcionalmente largo ${locale} ${size.width}`, async () => {
        await page.evaluate(async () => {
          const { useStore } = await import('/src/state/store.ts');
          useStore.setState((s) => ({ projects: s.projects.map((p) => p.id === 'p1' ? { ...p, name: 'Proyecto con un nombre excepcionalmente largo que debe tener un límite razonable' } : p) }));
        });
        await page.waitForFunction(() => document.querySelector('.capsule-project')?.textContent?.startsWith('Proyecto con'));
        const geometry = await page.locator('.capsule-project').evaluate((el) => ({ width: el.getBoundingClientRect().width, clipped: el.scrollWidth > el.clientWidth, full: el.closest('button').getAttribute('aria-label') }));
        assert.ok(geometry.width <= 240.1);
        assert.equal(geometry.clipped, true);
        assert.ok(geometry.full.includes('que debe tener un límite razonable'));
        return geometry;
      });
    }

    await page.setViewportSize({ width: 1024, height: 640 });
    await check(`U18 pestañas homónimas, menú y teclado ${locale}`, async () => {
      const paths = ['src/client/shared/index.ts', 'src/server/shared/index.ts', 'src/solo.ts', 'src/a.ts', 'src/b.ts', 'src/c.ts'];
      await page.evaluate(async (paths) => {
        const { useStore } = await import('/src/state/store.ts');
        useStore.setState((s) => ({ panel: { ...s.panel, open: true, active: 'collision-0', tabs: paths.map((path, i) => ({ id: `collision-${i}`, kind: 'file', title: path.split('/').at(-1), payload: { path } })) } }));
      }, paths);
      await page.waitForSelector('[role="tab"][aria-label="index.ts · client/shared"]');
      const tab = page.getByRole('tab', { name: 'index.ts · client/shared', exact: true });
      assert.equal(await tab.getAttribute('aria-description'), paths[0]);
      const closeName = locale === 'es' ? 'Cerrar pestaña index.ts · client/shared' : 'Close tab index.ts · client/shared';
      assert.equal(await page.getByRole('button', { name: closeName, exact: true }).count(), 1);
      const more = page.locator('.panel-tabs-more').first();
      assert.equal(await more.isVisible(), true);
      await more.click();
      const alternative = page.getByRole('menuitem', { name: 'index.ts · server/shared', exact: true });
      await alternative.click();
      const server = page.getByRole('tab', { name: 'index.ts · server/shared', exact: true });
      await server.waitFor();
      assert.equal(await server.getAttribute('aria-selected'), 'true');
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'index.ts · server/shared');
      await page.keyboard.press('Delete');
      await page.waitForFunction(async () => !(await import('/src/state/store.ts')).useStore.getState().panel.tabs.some((tab) => tab.id === 'collision-1'));
      return { paths, selectedFromMenu: 'index.ts · server/shared', keyboardClose: true };
    });

    await check(`U34 aviso único de cambios sin commit ${locale}`, async () => {
      await page.evaluate(async () => {
        const { useStore } = await import('/src/state/store.ts');
        useStore.setState((s) => ({ panel: { ...s.panel, open: false } }));
        const { openWorktreeDialog } = await import('/src/components/worktrees/WorktreeDialogs.tsx');
        openWorktreeDialog({ kind: 'create', project: useStore.getState().projects.find((p) => p.id === 'p1') });
      });
      const dialog = page.locator('dialog.wt-dialog');
      await dialog.locator('.wt-form').waitFor();
      const fragment = locale === 'es' ? 'cambios sin commit' : 'uncommitted changes';
      const warnings = await dialog.locator('.wt-note').allTextContents();
      assert.equal(warnings.filter((text) => text.includes(fragment)).length, 1);
      assert.equal(await dialog.locator('.wt-note[data-tone="warn"]').count(), 1);
      assert.ok(warnings.some((text) => text.includes('main')));
      await dialog.getByRole('button', { name: locale === 'es' ? 'Cancelar' : 'Cancel', exact: true }).click();
      return { warnings, performedCreation: false };
    });
  }
}
