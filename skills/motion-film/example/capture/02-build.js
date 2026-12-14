// Click Create, catch the moving bar as a burst, record the whole job as a time-lapse, and mark the real start and end.
h.mark('buildClickedAt');
await page.click('#create');
await page.locator('#report').waitFor();
await h.sleep(300);
const card = await h.box('#report');
await h.snap('13-building', { card: '#report' });
await h.burst('building-card', { x: card.x - 6, y: card.y - 6, w: card.w + 12, h: card.h + 12 }, 24, 60);
h.lapse.start('build', 1000);
await page.locator('#open').waitFor({ timeout: 120000 });
h.mark('builtAt');
h.lapse.stop();
await h.sleep(400);
await h.snap('14-ready', { card: '#report', open: '#open' });
return { seconds: Math.round((h.meta.builtAt - h.meta.buildClickedAt) / 1000), look: await h.look('14-ready') };
