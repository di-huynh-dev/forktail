/** Forktail's split tail follows a Git lane to a commit. */
export default function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path
        fill="var(--forktail-wing, #45e6c2)"
        d="M6 4L44 17Q51 20 55 29L57 32L39 42ZM49 68L72 60Q78 58 86 61L99 66L60 79Z"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        d={
          size < 28
            ? "M0 68L70 30Q78 25 86 31L99 33L88 39Q77 54 62 59L44 66L10 95L26 64Z"
            : "M0 68L70 30Q78 25 86 31L99 33L88 39Q77 54 62 59L44 66L10 95L29 64L42 57A5 5 0 1 0 40 53.5L27 60ZM81 34.2A2.6 2.6 0 1 1 75.8 34.2A2.6 2.6 0 1 1 81 34.2Z"
        }
      />
    </svg>
  );
}
