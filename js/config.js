// ---- Edit these before you deploy ----
export const CONFIG = {
  APP_NAME: "My Secretary",
  // From Google Cloud Console > APIs & Services > Credentials > OAuth client ID (type: Web application)
  GOOGLE_CLIENT_ID: "572307830569-a4h5vkvivlqi09it1p69ldochvq6tr21.apps.googleusercontent.com",
  // The Claude model the assistant uses. Users pay for it with their own key.
  CLAUDE_MODEL: "claude-sonnet-5-5",
  // Where people can get help setting up
  HELP_URL: "https://nadin-elshafey.netlify.app",
};

// What the app asks Google for. Calendar + read mail + drafts + send (sending always needs the user's tap).
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");
