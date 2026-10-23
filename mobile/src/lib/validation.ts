export function validateEmail(email: string): string {
  if (!email.trim()) {
    return "Email address is required.";
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email.trim())) {
    return "Enter a valid email address.";
  }

  return "";
}

export function validateRequiredPassword(
  password: string
): string {
  return password
    ? ""
    : "Password is required.";
}

export function validateNewPassword(
  password: string
): string {
  if (password.length < 8) {
    return "Use at least 8 characters.";
  }

  if (!/[A-Z]/.test(password)) {
    return "Include at least one uppercase letter.";
  }

  if (!/[a-z]/.test(password)) {
    return "Include at least one lowercase letter.";
  }

  if (!/[0-9]/.test(password)) {
    return "Include at least one number.";
  }

  return "";
}

export function validateName(
  name: string,
  label: string
): string {
  if (!name.trim()) {
    return `${label} is required.`;
  }

  if (name.trim().length > 100) {
    return `${label} must be 100 characters or fewer.`;
  }

  return "";
}
