import type { InputHTMLAttributes } from "react";

interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  accentClass?: string;
}

export function Slider({
  accentClass = "accent-cyan-400",
  className = "",
  ...rest
}: SliderProps) {
  return (
    <input
      type="range"
      className={`touch-target h-2 w-full cursor-pointer ${accentClass} ${className}`}
      {...rest}
    />
  );
}
