import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(145deg, #0f766e 0%, #164e63 100%)",
          borderRadius: 40,
        }}
      >
        <svg width="132" height="132" viewBox="0 0 340 340">
          <circle cx="260" cy="76" r="38" fill="#fbbf24" />
          <path d="M42 164 170 58l128 106h-25v125H67V164Z" fill="#fff" />
          <rect x="139" y="205" width="62" height="84" rx="8" fill="#0f766e" />
          <rect x="86" y="184" width="42" height="42" rx="5" fill="#67e8f9" />
          <rect x="212" y="184" width="42" height="42" rx="5" fill="#67e8f9" />
          <path d="M42 164 170 58l128 106" fill="none" stroke="#fef3c7" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
