interface EmblemProps {
  className?: string;
}

export function JarvisEmblem({ className = "w-7 h-7" }: EmblemProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="24"
        cy="24"
        r="19"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeOpacity="0.65"
        strokeDasharray="62 10 18 10"
      />
      <circle
        cx="24"
        cy="24"
        r="13.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeOpacity="0.45"
      />
      <path
        d="M24 8.5L13.5 36.5H18.2L20.4 30.2H27.6L29.8 36.5H34.5L24 8.5ZM21.8 25.8L24 19.2L26.2 25.8H21.8Z"
        fill="currentColor"
        fillOpacity="0.92"
      />
      <circle cx="24" cy="24" r="2.2" fill="#e0fbff" />
    </svg>
  );
}
