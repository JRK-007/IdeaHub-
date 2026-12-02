import * as React from "react";

interface IconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
}

/**
 * IdeaHub+ primary brand emblem matching public/icon.svg.
 */
export function BrandEmblem({ className = "w-5 h-5", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        d="M16 12.5C14.1 10.4 11.1 9.4 7.4 9.4C6.6 9.4 6 10 6 10.8V22C6 22.8 6.6 23.4 7.4 23.4C11 23.4 13.8 24.3 16 26C18.2 24.3 21 23.4 24.6 23.4C25.4 23.4 26 22.8 26 22V10.8C26 10 25.4 9.4 24.6 9.4C20.9 9.4 17.9 10.4 16 12.5Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path d="M16 12.5V25.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path
        d="M16 4.2L17.2 7.5L20.5 8.7L17.2 9.9L16 13.2L14.8 9.9L11.5 8.7L14.8 7.5L16 4.2Z"
        fill="#fbbf24"
      />
    </svg>
  );
}

/**
 * Custom scholarly Study Mentor emblem for the AI Assistant.
 * Combines a geometric owl-scholar crest with a subtle dialogue bookmark,
 * replacing the generic robot/bot icon.
 */
export function MentorEmblem({ className = "w-6 h-6", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* Scholarly dialogue crest silhouette */}
      <path
        d="M7 10.5C7 7.46 9.46 5 12.5 5H19.5C22.54 5 25 7.46 25 10.5V17.5C25 20.54 22.54 23 19.5 23H13.6L8.5 27V22.1C7.56 21.1 7 19.6 7 17.5V10.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Owl-scholar brow / open wings */}
      <path
        d="M10.5 11.2L16 13.4L21.5 11.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Focal insight eyes */}
      <circle cx="13" cy="15.4" r="1.35" fill="currentColor" />
      <circle cx="19" cy="15.4" r="1.35" fill="currentColor" />
      {/* Nib beak / compass point */}
      <path
        d="M16 16.5L14.8 18.6H17.2L16 16.5Z"
        fill="currentColor"
      />
    </svg>
  );
}
