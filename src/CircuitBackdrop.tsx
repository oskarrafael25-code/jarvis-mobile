export function CircuitBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
      aria-hidden="true"
    >
      {/* Sweeping diagonal orbital wave mesh behind the central globe */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full opacity-[0.38]"
      >
        <defs>
          <linearGradient id="jarvis-wave-grad" x1="0%" y1="30%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.08" />
            <stop offset="45%" stopColor="#22d3ee" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.08" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#jarvis-wave-grad)" strokeWidth="1">
          <path d="M-80 280 C 260 220, 460 440, 740 460 S 1180 420, 1520 760" />
          <path d="M-80 302 C 250 245, 470 460, 750 482 S 1190 445, 1520 790" />
          <path d="M-80 324 C 240 270, 480 480, 760 504 S 1200 470, 1520 820" />
          <path d="M-80 346 C 230 295, 490 500, 770 526 S 1210 495, 1520 850" />
          <path d="M-80 368 C 220 320, 500 520, 780 548 S 1220 520, 1520 880" />
          <path d="M-80 390 C 210 345, 510 540, 790 570 S 1230 545, 1520 910" />
          <path d="M-80 412 C 200 370, 520 560, 800 592 S 1240 570, 1520 940" />
          <path d="M-80 434 C 190 395, 530 580, 810 614 S 1250 595, 1520 970" />
        </g>
      </svg>

      {/* Top-left PCB circuit corner */}
      <svg
        viewBox="0 0 360 280"
        className="absolute top-0 left-0 w-[235px] sm:w-[320px] md:w-[380px] h-auto opacity-[0.58] text-cyan-400"
      >
        <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 32 H78 L112 66 H168" strokeOpacity="0.65" />
          <path d="M0 54 H60 L92 86 V142 L116 166" strokeOpacity="0.45" />
          <path d="M18 0 V84 L48 114 H104" strokeOpacity="0.7" />
          <path d="M44 0 V42 L74 72 H138 L156 54 H210" strokeOpacity="0.5" />
          <path d="M120 0 V28 L148 56" strokeOpacity="0.35" />
          <path d="M188 0 V40 L228 80 H272" strokeOpacity="0.28" />
          <path d="M24 140 H64 L88 164 V212" strokeOpacity="0.3" />
          {/* Precision ringed node */}
          <circle cx="58" cy="54" r="14" strokeOpacity="0.75" strokeWidth="1.6" />
          <circle cx="58" cy="54" r="9.5" strokeOpacity="0.5" strokeDasharray="3 3" />
          {/* Solder pad terminals */}
          <circle cx="168" cy="66" r="3" fill="currentColor" stroke="none" fillOpacity="0.75" />
          <circle cx="116" cy="166" r="3" fill="currentColor" stroke="none" fillOpacity="0.6" />
          <circle cx="104" cy="114" r="2.5" fill="currentColor" stroke="none" fillOpacity="0.7" />
          <circle cx="210" cy="54" r="3" fill="currentColor" stroke="none" fillOpacity="0.6" />
          <circle cx="272" cy="80" r="2.5" fill="currentColor" stroke="none" fillOpacity="0.4" />
          <circle cx="88" cy="212" r="2.5" fill="currentColor" stroke="none" fillOpacity="0.4" />
        </g>
      </svg>

      {/* Bottom-right PCB circuit corner */}
      <svg
        viewBox="0 0 360 280"
        className="absolute bottom-0 right-0 w-[235px] sm:w-[320px] md:w-[380px] h-auto opacity-[0.58] text-cyan-400 rotate-180"
      >
        <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 32 H78 L112 66 H168" strokeOpacity="0.65" />
          <path d="M0 54 H60 L92 86 V142 L116 166" strokeOpacity="0.45" />
          <path d="M18 0 V84 L48 114 H104" strokeOpacity="0.7" />
          <path d="M44 0 V42 L74 72 H138 L156 54 H210" strokeOpacity="0.5" />
          <path d="M120 0 V28 L148 56" strokeOpacity="0.35" />
          <path d="M188 0 V40 L228 80 H272" strokeOpacity="0.28" />
          <path d="M24 140 H64 L88 164 V212" strokeOpacity="0.3" />
          <circle cx="58" cy="54" r="14" strokeOpacity="0.75" strokeWidth="1.6" />
          <circle cx="58" cy="54" r="9.5" strokeOpacity="0.5" strokeDasharray="3 3" />
          <circle cx="168" cy="66" r="3" fill="currentColor" stroke="none" fillOpacity="0.75" />
          <circle cx="116" cy="166" r="3" fill="currentColor" stroke="none" fillOpacity="0.6" />
          <circle cx="104" cy="114" r="2.5" fill="currentColor" stroke="none" fillOpacity="0.7" />
          <circle cx="210" cy="54" r="3" fill="currentColor" stroke="none" fillOpacity="0.6" />
          <circle cx="272" cy="80" r="2.5" fill="currentColor" stroke="none" fillOpacity="0.4" />
          <circle cx="88" cy="212" r="2.5" fill="currentColor" stroke="none" fillOpacity="0.4" />
        </g>
      </svg>
    </div>
  );
}
