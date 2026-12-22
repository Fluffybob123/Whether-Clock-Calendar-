const TICKS = Array.from({ length: 60 }, (_, index) => index);

export function AnalogClock({ date }: { date: Date }) {
  const hours = date.getHours() % 12;
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();

  const hourAngle = (hours + minutes / 60) * 30;
  const minuteAngle = (minutes + seconds / 60) * 6;
  const secondAngle = seconds * 6;

  return (
    <svg
      className="analog-clock"
      viewBox="0 0 240 240"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="120" cy="120" r="112" fill="#FBF7EC" />
      <circle cx="120" cy="120" r="102" fill="none" stroke="#E8E0CF" strokeWidth="1.2" />

      {TICKS.map((tick) => {
        const major = tick % 5 === 0;
        return (
          <line
            key={tick}
            x1="120"
            y1={major ? 22 : 24}
            x2="120"
            y2={major ? 35 : 30}
            stroke={major ? '#1A2922' : '#A3ADA6'}
            strokeWidth={major ? 2.6 : 1.2}
            strokeLinecap="round"
            transform={`rotate(${tick * 6} 120 120)`}
          />
        );
      })}

      <line
        x1="120"
        y1="128"
        x2="120"
        y2="68"
        stroke="#1A2922"
        strokeWidth="7"
        strokeLinecap="round"
        transform={`rotate(${hourAngle} 120 120)`}
      />
      <line
        x1="120"
        y1="126"
        x2="120"
        y2="44"
        stroke="#1F5A44"
        strokeWidth="4.5"
        strokeLinecap="round"
        transform={`rotate(${minuteAngle} 120 120)`}
      />
      <line
        x1="120"
        y1="134"
        x2="120"
        y2="36"
        stroke="#D96F4E"
        strokeWidth="2"
        strokeLinecap="round"
        transform={`rotate(${secondAngle} 120 120)`}
      />

      <circle cx="120" cy="120" r="7" fill="#1A2922" />
      <circle cx="120" cy="120" r="2.6" fill="#F2B84B" />
    </svg>
  );
}
