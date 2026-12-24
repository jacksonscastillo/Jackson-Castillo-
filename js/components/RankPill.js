(() => {
  const { COLORS } = window.NMIS;
  const h = React.createElement;
  const {
    GREEN,
    GOLD,
    GRAY,
    RED
  } = COLORS;
  function RankPill({
    rank
  }) {
    if (rank === null || rank === undefined) return h('span', {
      style: {
        color: GRAY,
        fontSize: 12
      }
    }, 'N/A');
    const color = rank <= 5 ? GREEN : rank <= 15 ? GOLD : rank <= 30 ? GRAY : RED;
    return h('span', {
      style: {
        color,
        fontWeight: 600,
        fontFamily: "'DM Mono',monospace",
        fontSize: 13
      }
    }, rank === 0 ? 'Top' : `${rank}`);
  }

  window.NMIS = Object.assign(window.NMIS || {}, { RankPill });
})();
