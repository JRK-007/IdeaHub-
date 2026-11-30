/**
 * Clerk appearance for every auth surface (Sign in, Sign up, Verify email,
 * Forgot password, Reset password, User profile, Organization screens).
 *
 * All colors are hard-coded hex from the WCAG-AA spec so contrast never
 * depends on the parent theme.
 */
export const AUTH_COLORS = {
  // Page + card
  pageBg: "#0B1220",
  card: "#111827",
  cardBorder: "rgba(255,255,255,0.12)",
  // Inputs
  input: "#1F2937",
  inputBorder: "#374151",
  inputText: "#FFFFFF",
  placeholder: "#9CA3AF",
  focus: "#F97316",
  focusRing: "rgba(249,115,22,0.25)",
  // Text
  heading: "#FFFFFF",
  subheading: "#D1D5DB",
  label: "#E5E7EB",
  helper: "#B0B8C5",
  footer: "#C5CAD5",
  link: "#60A5FA",
  linkHover: "#93C5FD",
  // Buttons
  primaryFrom: "#F97316",
  primaryTo: "#EA580C",
  // Divider
  dividerLine: "rgba(255,255,255,0.15)",
  dividerText: "#D1D5DB",
  // Feedback
  errorBg: "#7F1D1D",
  errorBorder: "#EF4444",
  errorText: "#FECACA",
  successBg: "#14532D",
  successBorder: "#22C55E",
  successText: "#DCFCE7",
} as const;

export const authAppearance = {
  // Full-width, labelled buttons so every provider is readable on the dark card.
  options: { socialButtonsVariant: "blockButton" as const },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full max-w-full shadow-none",
    card: "bg-transparent shadow-none w-full p-0",
    headerTitle: "hidden",
    headerSubtitle: "hidden",

    // Primary CTA — orange gradient with glow
    formButtonPrimary: "auth-primary-btn",

    // Social OAuth buttons
    socialButtonsBlockButton: "auth-social-btn",
    socialButtonsBlockButtonText: "font-semibold text-base",
    socialButtonsProviderIcon: "auth-social-icon",

    // Inputs
    formFieldInput: "auth-input",
    formFieldLabel: "auth-label",
    formFieldInputShowPasswordButton: "auth-icon-btn",
    formFieldAction: "auth-link",

    // Footer
    footer: "bg-transparent border-none",
    footerAction: "bg-transparent",
    footerActionLink: "auth-link font-bold",
    footerActionText: "auth-footer-text",

    // Identity preview (during verification/reset flows)
    identityPreview: "auth-identity-preview",
    identityPreviewText: "text-white font-medium",
    identityPreviewEditButton: "auth-link font-bold",

    // Divider ("OR")
    dividerRow: "auth-divider-row",
    dividerLine: "auth-divider-line",
    dividerText: "auth-divider-text",

    // Feedback text under fields
    formFieldSuccessText: "auth-success-text",
    formFieldErrorText: "auth-error-text",
    formFieldWarningText: "auth-warning-text",
    formFieldHintText: "auth-helper-text",

    // Global alerts (Clerk error/success cards)
    alertText: "auth-alert-text",
    alert__danger: "auth-alert-danger",
    alert__success: "auth-alert-success",
    alert__warning: "auth-alert-warning",

    // Verification / OTP
    otpCodeFieldInput: "auth-otp-input",
    formHeaderTitle: "text-white font-bold text-lg",
    formHeaderSubtitle: "auth-subheading",

    // User profile / organization surfaces
    navbar: "auth-profile-navbar",
    navbarButton: "auth-profile-nav-btn",
    profileSectionTitle: "text-white font-semibold",
    profileSectionContent: "text-[#D1D5DB]",
    pageScrollBox: "bg-transparent",
    scrollBox: "bg-transparent",
    modalContent: "auth-modal-content",
    modalCloseButton: "auth-icon-btn",

    // Spinner
    spinner: "auth-spinner",
  },
  variables: {
    colorBackground: AUTH_COLORS.card,
    colorInputBackground: AUTH_COLORS.input,
    colorText: AUTH_COLORS.heading,
    colorTextSecondary: AUTH_COLORS.subheading,
    colorTextOnPrimaryBackground: "#FFFFFF",
    colorPrimary: AUTH_COLORS.primaryFrom,
    colorInputText: AUTH_COLORS.inputText,
    colorNeutral: "#FFFFFF",
    colorDanger: AUTH_COLORS.errorBorder,
    colorSuccess: AUTH_COLORS.successBorder,
    colorWarning: "#F59E0B",
    colorShimmer: "rgba(255,255,255,0.08)",
    borderRadius: "0.75rem",
    fontSize: "16px",
  },
} as const;
