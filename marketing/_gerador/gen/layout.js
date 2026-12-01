// Runs in the page: fits headlines to the canvas width and stacks blocks so nothing overlaps.
module.exports = async function layout() {
  await document.fonts.ready;
  const cv = document.getElementById('cv');
  const W = cv.offsetWidth, H = cv.offsetHeight;
  const limit = +cv.dataset.limit || (H > 1500 ? 1680 : 1270);
  const st = [...cv.querySelectorAll('.st')].filter((e) => e.style.top);
  const fsOf = (e) => parseFloat(getComputedStyle(e).fontSize);
  st.forEach((e) => { e.dataset.top = e.style.top; });
  for (let iter = 0; iter < 14; iter++) {
    st.forEach((e) => {
      const target = e.querySelector('.tape') || e;
      if (!(e.classList.contains('anton') || e.querySelector('.tape'))) return;
      e.style.whiteSpace = 'nowrap';
      let fs = fsOf(target);
      while ((e.getBoundingClientRect().right > W - 34 || (target === e && e.scrollWidth > e.clientWidth + 2)) && fs > 24) { fs *= 0.97; target.style.fontSize = fs + 'px'; }
    });
    st.forEach((e) => { e.style.top = e.dataset.top; });
    const sorted = [...st].sort((a, b) => parseFloat(a.dataset.top) - parseFloat(b.dataset.top));
    const placed = [];
    for (const e of sorted) {
      const r = e.getBoundingClientRect();
      let push = 0;
      for (const q0 of placed) {
        const q = q0.getBoundingClientRect();
        if (r.left < q.right - 4 && r.right > q.left + 4) push = Math.max(push, q.bottom + 22 - r.top);
      }
      if (push > 0) e.style.top = parseFloat(e.style.top) + push + 'px';
      placed.push(e);
    }
    const bottom = Math.max(0, ...st.map((e) => e.getBoundingClientRect().bottom));
    if (bottom <= limit) break;
    st.forEach((e) => { if (e.classList.contains('anton')) e.style.fontSize = fsOf(e) * 0.93 + 'px'; });
  }
};
