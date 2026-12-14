// Open the app, snap the empty board, open the dialog and type the name one letter at a time.
// Each snap stores the boxes of the controls the film's cursor will visit.
const app = `file://${path.join(h.dir, '..', 'app', 'index.html')}`;
await page.goto(app);
await h.sleep(400);
await page.mouse.move(900, 700);
await h.snap('10-board', { add: '#new' });
await page.click('#new');
await page.locator('#name').waitFor();
await h.sleep(300);
const panel = await h.box('#dlg');
await h.snap('11-dialog', { dialog: '#dlg', input: '#name', create: '#create' });
const clip = { x: panel.x - 8, y: panel.y - 8, w: panel.w + 16, h: panel.h + 16 };
const word = 'Q3 revenue';
for (let i = 1; i <= word.length; i++) {
  await page.keyboard.type(word[i - 1]);
  await h.sleep(60);
  await h.patch(`type-${String(i).padStart(2, '0')}`, clip);
}
await h.snap('12-typed', { dialog: '#dlg', create: '#create' });
return { clip, look: await h.look('12-typed') };
