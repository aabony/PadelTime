// The idea of a night in one picture: three games seen from above, and
// everyone you've shared a court with so far, counted. You are the lime dot.

const GAMES = [
  { label: "Game 1", you: [30, 158], others: [[70, 142], [32, 48], [68, 60]] },
  { label: "Game 2", you: [68, 60], others: [[31, 46], [30, 144], [70, 158]] },
  { label: "Game 3", you: [70, 144], others: [[31, 158], [31, 60], [69, 46]] },
];

export function NewPartners() {
  return (
    <figure>
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {GAMES.map((g, i) => (
          <div key={g.label}>
            <svg viewBox="0 0 100 204" className="block w-full" aria-hidden="true">
              <g fill="none" stroke="#fff" strokeWidth="2">
                <rect x="1" y="2" width="98" height="200" rx="3" fill="#fff" fillOpacity=".1" />
                <path d="M1 33H99M1 171H99M50 33V171" strokeOpacity=".7" />
                <path d="M-1 102H101" strokeWidth="4" />
              </g>
              {g.others.map(([x, y], j) => (
                <g key={j}>
                  <circle cx={x} cy={y} r="13" fill="#fff" />
                  <text x={x} y={y + 4.7} textAnchor="middle" fontSize="13" fontWeight="800" fill="#2247e3">
                    {i * 3 + j + 1}
                  </text>
                </g>
              ))}
              <circle cx={g.you[0]} cy={g.you[1]} r="15" fill="#d9fb45" />
              <text x={g.you[0]} y={g.you[1] + 4} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#0f1d35">
                You
              </text>
            </svg>
            <p className="mt-2 text-center text-sm font-bold text-white">{g.label}</p>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 text-balance text-center text-white">Three games in, you've met up to nine people.</figcaption>
    </figure>
  );
}
