// Nell's letter: why she hid the cuffs, and what Meridian did. Each brass rivet (see rewards.js) is hollow, with a page inside.
// The pages come in this order whichever rivet is found first. They open once Eddie is standing still enough to read.
export const PAGES = [
  'Sixteen rivets, sixteen pages. I put them up high, love, where nobody in a suit would ever read them.',
  'It started with Danny Rourke. He fell off the arch in ’85, waiting for a ladder that was late. He lived. He never climbed again.',
  'So I went home and boiled toffee until I’d worked out how it stretches. Your mother ate the failures.',
  'The first line held a brick. The second held me. The third held me and the brick, which I’d forgotten to put down.',
  'South pylon, two in the morning, 1987. I wasn’t falling and I wasn’t climbing. I still don’t have a word for it.',
  'I made two pairs. One for me and one for my apprentice, Col Harker. Bright lad. He held the torch.',
  'Col wanted to sell them. I wanted every rigger in the country to have a pair for nothing. We had that argument in the wind for a year.',
  'I drew it all up to give away. The form had a box for the inventor. Col said he’d post it for me.',
  'I never heard back. I thought nobody wanted it. I was at work on the Monday.',
  'In ’94 Col left to start a firm. I gave him the brass compass off my bench, so he’d always know where he stood. It says MERIDIAN on the lid.',
  'Then I saw his patent. My drawings, my coffee ring, his name. He’d never posted the form. He’d kept it.',
  'I could have gone to court. I had the notebooks. I also had your mum, a mortgage and a bad knee, and he had lawyers.',
  'Then one of his failed. He’d left out the little wheel, to save eleven dollars a pair. A young courier broke both legs, and Meridian said it was the kid’s own fault.',
  'So I made a deal. They’d fit my wheel to every pair, and I’d never say whose it was. Everyone since has got home. I’d sign it again tomorrow.',
  'That’s why the locker. I wasn’t hiding them, love, I was keeping my word. I promised I’d never tell a soul. Nobody thought to ask about leaving you a key.',
  'The deal ends when I do. The signed copy’s rolled up in here: his name, mine, the wheel and the kid. Do what you think is right. And eat something.',
];

const END = ['', 'The signed page goes up on the wall at Topside, next to the lamington roster.'], LAST = ['', 'A week later there’s a name painted inside the arch of the Harbour Bridge, where only riggers go. Nobody owns up to it.'];
/** What is said once the last page is read. met: does Eddie know Juno well enough by now? */
const after = (met) => [['Eddie', 'She didn’t lose. She traded.'], ...(met ? [['Juno', 'The little wheel on my cuff. That’s hers?'], ['Eddie', 'On every pair they ever sold.'], ['Juno', 'Then I’ve been getting home on Nell Marlow for four years. Somebody should have told me.'], ['Eddie', 'She wasn’t allowed to.']] : [['Bev', 'Thirty years I knew her, and she told me it was the knee.'], ['Eddie', 'It was partly the knee.']]), END, LAST];

export class Letter {
  /** parts: { rewards, story, jobs, surprises, drones }. How many pages have been read is kept with the rivets. */
  constructor(hero, parts) { Object.assign(this, parts, { hero }); this.still = 0; }
  /** Pages in hand, and those read. */
  get found() { return Math.min(PAGES.length, this.rewards.data.rivets.length); }
  get read() { return Math.min(this.found, this.rewards.data.read ?? 0); }

  update(dt) {
    const { jobs, story, surprises, drones, hero: h } = this, free = this.read < this.found && jobs.stage === 'idle' && !jobs.open && !story.busy && !surprises.now && !drones.hunt && h.grounded && !h.roll; this.still = free ? this.still + dt : 0;
    if (this.still > 1) { this.still = 0; this.open(); }
  }
  open() {
    const from = this.read, to = this.found, lines = PAGES.slice(from, to).map((t, i) => [`Nell, page ${from + i + 1} of ${PAGES.length}`, `“${t}”`]); if (!from) lines.unshift(['Eddie', 'This rivet’s hollow. There’s paper rolled up inside.']); if (to === PAGES.length) lines.push(...after(this.story.done > 3));
    this.jobs.said = 0.01; this.story.talk(lines, () => { this.rewards.data.read = to; this.rewards.save(); }, 'Done');
  }
}
