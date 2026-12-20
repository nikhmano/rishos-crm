import Image from "next/image";
import { cn } from "@/lib/utils";
import type { StaffMember } from "@/lib/staff";

// Brand colours only: yellow and black.
const TONES: Record<NonNullable<StaffMember["tone"]>, string> = {
  blue: "bg-[#1a1a1d] text-sunflower",
  sunflower: "bg-[#F2C230] text-black",
  terracotta: "bg-[#1a1a1d] text-sunflower",
  lawn: "bg-[#F2C230] text-black",
};

/**
 * Round face crop for a staff member. Zooms into the face using the
 * focal point in staff.ts. Falls back to their initial when there's no photo.
 */
export function StaffAvatar({
  member,
  size = 32,
  className,
}: {
  member: StaffMember;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cn(
        "relative grid shrink-0 select-none place-items-center overflow-hidden rounded-full [-webkit-user-drag:none] bg-sunflower/15 font-semibold text-sunflower ring-1 ring-white/10",
        className,
      )}
    >
      {member.photo && member.face ? (
        <FaceCrop src={member.photo} face={member.face} size={size} />
      ) : member.photo ? (
        // A photo added in the app: no face point, so it just fills the circle.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={member.photo}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span
          style={{ fontSize: Math.round(size * 0.4) }}
          className={cn(
            "absolute inset-0 grid place-items-center font-heading tracking-[-0.02em]",
            TONES[member.tone ?? "blue"],
          )}
        >
          {member.name[0]}
        </span>
      )}
    </span>
  );
}

/** Places the photo so the face centre lands in the middle of the circle. */
function FaceCrop({
  src,
  face,
  size,
}: {
  src: string;
  face: NonNullable<StaffMember["face"]>;
  size: number;
}) {
  const w = size * face.zoom;
  const h = w * face.ratio;
  return (
    <Image
      src={src}
      alt=""
      draggable={false}
      width={Math.round(w)}
      height={Math.round(h)}
      sizes={`${Math.round(w * 2)}px`}
      // One shared grade so phones and lighting don't show from face to face.
      className="absolute max-w-none brightness-[1.02] contrast-[1.04] saturate-[0.85] sepia-[0.08]"
      style={{
        width: w,
        height: h,
        // Clamp so the photo always covers the whole circle, with no empty edges.
        left: Math.min(0, Math.max(size - w, size / 2 - face.x * w)),
        top: Math.min(0, Math.max(size - h, size / 2 - face.y * h)),
      }}
    />
  );
}
