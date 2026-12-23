import { Bird } from "./icons";

const LETTERS =
  "M0 5H64L55 21H18V41H51L43 57H18V91H0ZM89 28C108 28 122 42 122 60.5S108 93 89 93 56 79 56 60.5 70 28 89 28ZM89 43C79.5 43 73 51 73 60.5S79.5 78 89 78 105 70 105 60.5 98.5 43 89 43ZM131 30H148V40C153 32 159 29 170 29V46H165C155 46 148 52 148 63V91H131ZM178 1H195V52L216 30H237L211 57L238 91H217L199 68L195 72V91H178ZM246 14L263 9V30H281V45H263V68Q263 77 272 77H280V91H266Q246 91 246 70V45H236L246 34ZM333 30H350V91H333V84Q327 93 314 93C297 93 286 79 286 60.5S298 28 314 28Q327 28 333 37ZM318 44C309 44 303 51 303 60.5S309 77 318 77 333 70 333 60.5 327 44 318 44ZM362 30H379V91H362ZM392 1H409V91H392Z";

export function Logo() {
  return (
    <span
      role="img"
      aria-label="Forktail"
      className="flex [--bird:#061e28] [--wing:#028374] dark:[--bird:#f3fcfa] dark:[--wing:#45e6c2]"
    >
      <Bird className="logo-bird pointer-events-none size-7" />
      <svg className="h-7 w-[101px]" viewBox="122 0 440 122" aria-hidden="true">
        <g transform="translate(147 14)" fill="var(--bird)" fillRule="evenodd">
          <path d={LETTERS} />
          <circle cx="370.5" cy="11" r="10" fill="var(--wing)" />
        </g>
      </svg>
    </span>
  );
}
