// Caption drafts through any OpenAI-compatible API (xAI by default). Own key only: AI_API_KEY.
export const ai = {
  key: process.env.AI_API_KEY || '',
  base: (process.env.AI_BASE_URL || 'https://api.x.ai/v1').replace(/\/$/, ''),
  model: process.env.AI_MODEL || 'grok-4',
};
export const hasAI = () => !!ai.key;

const SYSTEM = `You write Facebook captions for "American Patriot News", a conservative American news page.
Rules for every caption:
- Read the full article text you are given and use only facts from it. Never invent names, numbers, dates or quotes.
- Line 1 is a punchy headline in Title Case. Put one or two key words in ALL CAPS for emphasis. End it with "!" or "?" only if it fits.
- Then a blank line, then 4 to 7 short paragraphs of one to three sentences each, separated by blank lines.
- Paragraph 2 sets the scene: who, where, when. Middle paragraphs walk through what happened in order.
- Include at least one direct quote from the article, word for word, with who said it.
- The last paragraph says where things stand now or what happens next.
- Total length 100 to 300 words (aim for 180 to 250).
- Plain text only: no hashtags, no emojis, no links, no markdown, no "Source:" lines, no questions to the reader.
- Write like a fast-moving news page, confident and clear, not like an opinion column.`;

export async function caption({ title, sources }) {
  if (!ai.key) { const e = new Error('AI_API_KEY is not set on this server, so captions are not written automatically. Write or paste the caption and press Save Edits.'); e.code = 'NO_AI'; throw e; }
  const src = sources.map((s, i) => `SOURCE ${i + 1}${s.url ? ' (' + s.url + ')' : ''}${s.title ? '\nTitle: ' + s.title : ''}\n${(s.text || s.desc || '').slice(0, 9000)}`).join('\n\n---\n\n');
  const user = `Story: ${title}\n\n${src}\n\nWrite the caption now. Return only the caption text.`;
  for (let i = 0; ; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 90000);
    try {
      const r = await fetch(ai.base + '/chat/completions', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.key }, body: JSON.stringify({ model: ai.model, temperature: 0.7, max_tokens: 1200, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`AI API ${r.status}: ${d.error?.message || d.error || ''}`);
      let text = (d.choices?.[0]?.message?.content || '').trim().replace(/^```\w*\n?|```$/g, '').replace(/\*\*/g, '').replace(/#\w+/g, '').trim();
      return text;
    } catch (e) { if (i >= 2 || !/AI API (429|5\d\d)|abort/i.test(e.message)) throw e; await new Promise(r => setTimeout(r, 4000 * (i + 1))); }
    finally { clearTimeout(t); }
  }
}
export const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
