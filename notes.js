// Turns the Bridge's old Roman-Urdu notes into English (same map the Sheet's Code.gs used). No DOM here: the background worker uses it too.
var Notes = {
  MAP: [
    [/dry-run: form bhar diya,/i, 'Dry run: form filled,'],
    [/\s*nahi dabaya\s*/i, ' was not clicked '],
    [/URL sahi nahi\.\s*Aise likhein:/i, 'Invalid URL. Write it like:'],
    [/atak gaya, insaan ne waqt par jawab nahi diya/i, 'Stuck: no human answer in time'],
    [/Aap ke jawab (\d+) baar samajh nahi aaye:/i, 'Your answers were not understood $1 times:'],
    [/Gemini (\d+) koshishon ke baad bhi jawab nahi de raha/i, 'Gemini gave no answer after $1 tries']
  ],
  en: function (t) {
    var x = String(t === undefined || t === null ? '' : t);
    if (!x) return '';
    Notes.MAP.forEach(function (m) { x = x.replace(m[0], m[1]); });
    return x.replace(/\s{2,}/g, ' ').trim();
  }
};
