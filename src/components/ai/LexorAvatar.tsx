interface LexorAvatarProps {
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<LexorAvatarProps["size"]>, string> = {
  xs: "h-5 w-5",
  sm: "h-7 w-7",
  md: "h-9 w-9",
  lg: "h-16 w-16",
};

export function LexorAvatar({ size = "sm", className = "" }: LexorAvatarProps) {
  return (
    <span
      className={`inline-flex shrink-0 overflow-hidden rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[#141416] ${SIZE_CLASSES[size]} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/lexor-avatar.jpg"
        alt="Lexor"
        className="h-full w-full object-cover object-top"
      />
    </span>
  );
}
