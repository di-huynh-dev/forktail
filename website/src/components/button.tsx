import type { ComponentProps } from "react";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-[10px] border font-semibold leading-tight no-underline transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]";
const LOOK = {
  primary: "border-transparent bg-action text-on-action hover:bg-action-hover",
  quiet: "border-line-strong hover:border-text hover:bg-raised",
};
const SIZE = { md: "min-h-12 px-5.5 lg:max-xl:px-4", sm: "min-h-11 px-4 text-base" };

type Style = { look?: keyof typeof LOOK; size?: keyof typeof SIZE };

const style = ({ look = "quiet", size = "md" }: Style, className = "") =>
  `${BASE} ${LOOK[look]} ${SIZE[size]} ${className}`;

export function Button({ look, size, className, ...props }: ComponentProps<"button"> & Style) {
  return <button type="button" className={style({ look, size }, className)} {...props} />;
}

export function ButtonLink({ look, size, className, ...props }: ComponentProps<"a"> & Style) {
  return <a className={style({ look, size }, className)} {...props} />;
}
