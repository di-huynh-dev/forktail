const PATHS = {
  branch: "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 9a9 9 0 0 1-9 9",
  pass: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8.5 12.2l2.4 2.4 4.6-4.8",
  fail: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM15 9l-6 6M9 9l6 6",
  run: "M12 3a9 9 0 1 1-8.5 6",
  play: "M7 4.5v15l12-7.5Z",
  check: "M5 12.5l4.5 4.5L19 7",
  plus: "M12 5v14M5 12h14",
};

export function Icon({ name, className = "" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg
      className={`inline-block size-[1em] shrink-0 fill-none stroke-current stroke-2 ${className}`}
      viewBox="0 0 24 24"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Bird({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path fill="var(--wing, #45E6C2)" d="M6 4L44 17Q51 20 55 29L57 32L39 42Z" />
      <path fill="var(--wing, #45E6C2)" d="M49 68L72 60Q78 58 86 61L99 66L60 79Z" />
      <path
        fill="var(--bird, #F3FCFA)"
        fillRule="evenodd"
        d="M0 68L70 30Q78 25 86 31L99 33L88 39Q77 54 62 59L44 66L10 95L29 64L42 57A5 5 0 1 0 40 53.5L27 60ZM81 34.2A2.6 2.6 0 1 1 75.8 34.2A2.6 2.6 0 1 1 81 34.2Z"
      />
    </svg>
  );
}
