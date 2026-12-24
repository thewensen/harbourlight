// Runs in the page: plays `seconds` of the game into an offline recording, calling script(frame) before each step. Resolves to [left, right] samples.
window.record = async (seconds, script, { rate = 32000, music = true, effects = true } = {}) => {
  const { sound: s, step } = game, ctx = new OfflineAudioContext(2, seconds * rate, rate); let i = 0;
  s.muted = false; await s.load(ctx); s.build(ctx); if (music) await s.score.ready; if (!music) s.tunes.gain.value = 0; if (!effects) s.fx.gain.value = 0;
  const tick = () => { script?.(i); for (const _ of [0, 1]) step(1 / 60); if (music) s.score.fill(ctx.currentTime + 0.3); i++; const t = i / 30; if (t < seconds - 0.05) ctx.suspend(t).then(tick); ctx.resume(); };
  ctx.suspend(0).then(tick);
  const b = await ctx.startRendering(); s.ctx = null; return [b.getChannelData(0), b.getChannelData(1)];
};
