const g = game, gl = g.renderer.getContext(), px = new Uint8Array(4), R = g.renderer; R.setAnimationLoop(null);
const time = (label, n = 14) => { const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); g.light.update(); g.post.render(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((a, b) => a - b); return +t[t.length >> 1].toFixed(1); };
const out = { size: [gl.drawingBufferWidth, gl.drawingBufferHeight] }; time('', 6); out.all = time();
const P = g.post.composer.passes; const ao = P[0]; 
if (ao.configuration) { ao.configuration.intensity; const s = ao.beautyRenderTarget.samples; ao.beautyRenderTarget.samples = 0; ao.beautyRenderTarget.dispose(); time('', 4); out.noMSAA = time(); ao.beautyRenderTarget.samples = s; ao.beautyRenderTarget.dispose(); time('', 4); }
P[1].enabled = false; out.noBloom = time(); P[1].enabled = true;
R.shadowMap.autoUpdate = false; time('', 3); out.shadowsFrozen = time(); 
const S = g.scene; const hide = (name, f) => { const h = []; S.traverse((o) => { if (o.isMesh && f(o)) { if (o.visible) { o.visible = false; h.push(o); } } }); out[name] = time(); h.forEach((o) => (o.visible = true)); };
const m = g.mats; hide('noBuildings', (o) => o.material === m.building); hide('noGround', (o) => o.renderOrder === 1); hide('noRoads', (o) => o.material === m.road); hide('noCards', (o) => o.material === g.props.cardMat); hide('noInstances', (o) => o.isInstancedMesh); hide('noTrim', (o) => o.material === g.props.trimMat);
R.setRenderTarget(null); { const t = []; for (let i = 0; i < 10; i++) { const a = performance.now(); R.render(S, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((a, b) => a - b); out.plainRenderOnly = +t[5].toFixed(1); out.tris = R.info.render.triangles; out.calls = R.info.render.calls; }
{ R.shadowMap.autoUpdate = true; R.info.autoReset = false; R.info.reset(); g.post.render(0.016); out.fullTris = R.info.render.triangles; out.fullCalls = R.info.render.calls; }
return out;
