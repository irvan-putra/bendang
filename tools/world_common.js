// The world tile graph's connected components: the land masses both world checks walk. One walk,
// so the check that counts islands and the check that picks the biggest one count the same tiles.
/**
 * Every tile's component number and each component's size, over the neighbours a world build
 * gives. `comp[i]` is -1 until the scripted playthrough reaches it; `sizes[k]` is how many tiles component k has.
 * @param {{n: number, nbr: Array<Array<number>>}} W
 */
function landComponents(W) {
  const comp = new Int32Array(W.n).fill(-1);
  const sizes = [];
  let nc = 0;
  for (let i = 0; i < W.n; i++) {
    if (comp[i] >= 0) continue;
    const st = [i];
    let c = 0;
    comp[i] = nc;
    while (st.length) {
      const a = st.pop();
      c++;
      for (const b of W.nbr[a])
        if (comp[b] < 0) {
          comp[b] = nc;
          st.push(b);
        }
    }
    sizes.push(c);
    nc++;
  }
  return { comp, sizes };
}

module.exports = { landComponents };
