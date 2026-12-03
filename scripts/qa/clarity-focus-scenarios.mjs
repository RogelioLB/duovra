import assert from 'node:assert/strict';

const objective = 'Mantener los datos del usuario y las acciones existentes. '.repeat(8) + 'Restricción final: no publicar ni eliminar archivos.';
export function duoFocusFixture(text = objective) {
  return { view: { phases: [], run: {
    id: 'phase3-duo', conversationId: 'phase3-conversation', projectId: 'phase3-preview', worktreeId: null,
    root: 'C:/Duovra/Fixture', modality: 'verified', state: 'awaitingApproval', config: {}, request: text,
    anchorMessageId: null, plan: { objective: text, phases: [], acceptanceCriteria: Array.from({ length: 20 }, (_, i) => ({ id: `AC${i}`, text: `Criterio de aceptación ${i}: conservar el comportamiento aprobado.` })) },
    planVersion: 1, planWarnings: [], approval: { required: true, reasons: ['manual'], blocking: [], sensitive: [], decision: null },
    instructions: [], cycles: 0, retries: 0, currentPhase: null, resume: null, detail: null, pauseRequested: false,
    limitReached: null, baseline: null, summary: null, revision: 1, createdAt: Date.now(), updatedAt: Date.now(), deadline: null, finishedAt: null,
  } } };
}

/** Escenarios focalizados sobre componentes reales; check registra fallo/resultado en el arnés padre. */
export async function focusScenarios(page, check) {
  await check('X06 · visor estable, centrado y foco normal/ampliado', async () => {
    await page.evaluate(() => window.phase3.mount('visual', {
      title: 'Fixture estable', source: { kind: 'svg', text: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="160"><rect width="300" height="160" fill="#346bad"/></svg>' },
    }));
    await page.locator('.visual-canvas img').waitFor();
    await page.evaluate(() => { window.phase3.originalDialog = document.querySelector('.visual-embedded'); window.phase3.originalArtifact = document.querySelector('.visual-canvas img'); });
    const sizes = [];
    for (const viewport of [{ width: 760, height: 520 }, { width: 1366, height: 860 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(viewport);
      const normal = await page.locator('.visual-embedded').evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, modal: el.matches(':modal') }; });
      assert.equal(normal.modal, false);
      assert.ok(normal.x >= 0 && normal.y >= 0 && normal.x + normal.width <= viewport.width + 1);
      await page.getByRole('button', { name: 'Ampliar vista', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('.visual-expanded:modal') && document.activeElement?.hasAttribute('data-collapse-visual'));
      const state = await page.evaluate(() => {
        const dialog = document.querySelector('.visual-expanded'); const r = dialog.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, centeredX: Math.abs(r.x + r.width / 2 - innerWidth / 2), centeredY: Math.abs(r.y + r.height / 2 - innerHeight / 2),
          stable: window.phase3.originalDialog === dialog && window.phase3.originalArtifact === document.querySelector('.visual-canvas img') };
      });
      assert.equal(state.stable, true); assert.ok(state.centeredX <= 1 && state.centeredY <= 1, JSON.stringify(state));
      assert.ok(state.x >= 11 && state.y >= 11); sizes.push({ viewport, normal, ...state });
      if (viewport.width === 1366) await page.keyboard.press('Escape');
      else await page.getByRole('button', { name: 'Volver a la vista normal', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('.visual-embedded') && document.activeElement?.getAttribute('aria-label') === 'Ampliar vista');
      assert.equal(await page.evaluate(() => window.phase3.originalDialog === document.querySelector('.visual-embedded') && window.phase3.originalArtifact === document.querySelector('.visual-canvas img')), true);
      const restored = await page.locator('.visual-embedded').evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
      for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(restored[key] - normal[key]) <= 1, JSON.stringify({ normal, restored }));
    }
    return sizes;
  });

  await check('U08/X01 y U11 · objetivo completo, teclado y separación de acciones', async () => {
    await page.setViewportSize({ width: 760, height: 520 });
    await page.evaluate((props) => window.phase3.mount('duo', props), duoFocusFixture());
    await page.locator('.duo-actions').first().scrollIntoViewIfNeeded();
    const read = page.getByRole('button', { name: 'Leer objetivo completo', exact: true });
    await read.waitFor();
    const collapsed = await page.locator('.duo-decision-context strong').evaluate((el) => ({ visible: el.clientHeight, total: el.scrollHeight }));
    assert.ok(collapsed.total > collapsed.visible);
    await read.focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.classList.contains('duo-full-objective'));
    assert.ok((await page.locator('.duo-full-objective').textContent()).endsWith('Restricción final: no publicar ni eliminar archivos.'));
    await page.locator('.duo-full-objective').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const final = await page.locator('.duo-full-objective').evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
    assert.equal(final, true);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.textContent === 'Leer objetivo completo');
    await page.setViewportSize({ width: 1366, height: 860 });
    const end = await page.getByRole('button', { name: 'Terminar aquí', exact: true }).boundingBox();
    const stop = await page.getByRole('button', { name: 'Detener Duo', exact: true }).boundingBox();
    assert.ok(end && stop && (stop.y >= end.y + end.height || stop.x - end.x - end.width >= 18));
    // Un objetivo corto, aunque su original quede fuera del scroll, no necesita desplegable.
    await page.setViewportSize({ width: 760, height: 520 });
    await page.evaluate((props) => window.phase3.mount('duo', props), duoFocusFixture('Objetivo breve.'));
    await page.locator('.duo-actions').first().scrollIntoViewIfNeeded();
    await page.locator('.duo-objective').filter({ hasText: 'Objetivo breve.' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Leer objetivo completo', exact: true }).count(), 0);
    await page.evaluate((props) => window.phase3.mount('duo', props), duoFocusFixture('Conservar las restricciones del objetivo y los datos del usuario al ampliar la interfaz, sin reiniciar la página ni perder el contexto de la decisión actual.'));
    await page.locator('.duo-card').evaluate((el) => { el.style.width = '240px'; });
    await page.locator('main').evaluate((el) => { el.style.height = '240px'; });
    await page.locator('.duo-actions').first().scrollIntoViewIfNeeded();
    await read.waitFor();
    await page.locator('.duo-card').evaluate((el) => { el.style.width = '700px'; });
    await read.waitFor({ state: 'hidden' });
    return { collapsed, finalRestrictionReachable: final, actionGap: stop.x - end.x - end.width };
  });

  await check('U20/X03 · Live Preview conserva estado y aísla foco al ampliar', async () => {
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.evaluate(() => {
      const lp = window.phase3.useLP;
      const space = 'phase3-preview';
      const config = lp.getState().config(space);
      lp.setState({ configs: { ...lp.getState().configs, [space]: { ...config, url: 'http://localhost:5173/fixture', recent: ['http://localhost:5173/fixture'] } },
        open: { [space]: true }, expanded: false, drawer: { [space]: null },
        element: { [space]: { node: 7, info: { selector: '#fixture', text: 'Selección conservada' } } },
        live: { [space]: { space, alive: true, seq: 9, nav: { url: 'http://localhost:5173/fixture', title: 'Fixture', loading: false, canGoBack: false, canGoForward: false }, counts: { errors: 2, warnings: 1, failed: 1 }, inspecting: false } },
      });
      window.phase3.mount('preview', { space });
    });
    await page.locator('[data-lp-expand]').waitFor();
    await page.evaluate(() => { window.phase3.originalPreview = document.querySelector('.lp-root'); window.phase3.originalAddress = document.querySelector('.lp-address input'); });
    const states = [];
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.locator('[data-lp-expand]').click();
      await page.waitForFunction(() => document.querySelector('.lp-expanded') && document.activeElement?.hasAttribute('data-lp-expand'));
      for (const key of [...Array(20).fill('Tab'), ...Array(20).fill('Shift+Tab')]) {
        await page.keyboard.press(key);
        assert.equal(await page.evaluate(() => document.querySelector('.lp-expanded').contains(document.activeElement)), true);
      }
      const state = await page.evaluate(() => ({
        stable: window.phase3.originalPreview === document.querySelector('.lp-root') && window.phase3.originalAddress === document.querySelector('.lp-address input'),
        url: window.phase3.useLP.getState().configs['phase3-preview'].url,
        seq: window.phase3.useLP.getState().live['phase3-preview'].seq,
        counts: window.phase3.useLP.getState().live['phase3-preview'].counts,
        selection: window.phase3.useLP.getState().element['phase3-preview'],
        isolated: Array.from(document.body.children).filter((el) => el instanceof HTMLElement && !el.classList.contains('lp-expanded')).every((el) => el.inert),
      }));
      assert.equal(state.stable, true); assert.equal(state.isolated, true); assert.equal(state.url, 'http://localhost:5173/fixture'); assert.equal(state.seq, 9); assert.deepEqual(state.counts, { errors: 2, warnings: 1, failed: 1 }); assert.equal(state.selection.node, 7); states.push(state);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.lp-expanded') && document.activeElement?.hasAttribute('data-lp-expand'));
      assert.equal(await page.evaluate(() => document.getElementById('root')?.inert || false), false);
    }
    for (const mode of ['inline', 'overlay']) {
      await page.evaluate((mode) => {
        window.phase3.store.setState({ activeProjectId: 'phase3-preview', activeWorktreeId: null, activeConversationId: null, panel: { open: true, tabs: [], active: 'preview' } });
        window.phase3.mount('panel', { mode });
      }, mode);
      await page.locator('#workbench [data-lp-expand]').waitFor();
      for (let cycle = 0; cycle < 3; cycle++) {
        await page.locator('[data-lp-expand]').click();
        await page.waitForFunction(() => document.querySelector('.lp-expanded') && document.activeElement?.hasAttribute('data-lp-expand'));
        assert.equal(await page.locator('#workbench').evaluate((el) => el.matches(':modal')), false);
        for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
          await page.keyboard.press(key);
          assert.equal(await page.evaluate(() => document.querySelector('.lp-expanded').contains(document.activeElement)), true);
        }
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.lp-expanded') && document.activeElement?.hasAttribute('data-lp-expand'));
        assert.equal(await page.locator('#workbench').evaluate((el) => el.matches(':modal')), mode === 'overlay');
      }
      states.push({ parentMode: mode, cycles: 3, restored: true });
    }
    return states;
  });
}
