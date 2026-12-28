# Signing in to the dashboard

Open the dashboard and choose **Sign in**. Use the email address on your
Profile, or choose **Continue with GitHub** or **Continue with GitLab** if
shown. An invitation to an Organization opens its own sign-up or sign-in
page. Use the address the invitation was sent to.

## Email and password

Enter your email and select **Send code**. Enter the six-digit code from
your inbox in the same browser within five minutes. If your address still
needs verification, the email contains a link to set your password. Open
the link and set your password to sign in.

On installations that can't email sign-in codes, the dashboard asks for
your email and password. If you've already set up two-factor authentication,
have your authenticator code ready.

If you're new and registration is open, choose **Sign up**. When the
dashboard shows a waiting list, you can leave your email for a sign-up link
when a place opens. If you already have a Profile, choose **Sign in** on
the waiting-list page.

## SMS code

When the sign-in field says **Email or mobile number**, enter the mobile
number you've verified on your Profile. On CloudAgent, you can enter your Iranian mobile number starting with `09`.
Select **Send code**, then enter
the six-digit SMS code in the same browser within five minutes. To add a
number, go to **Profile → Security → Mobile number** and verify it with the
code you receive.

If no text arrives, select **No text? Get the code by email** and enter your
email instead. The same goes for signing up: the code from your email is
enough, and you can add your number later in your profile.

## Signing in with GitHub or GitLab

Choose **Continue with GitHub** or **Continue with GitLab** and approve
the request there. Each button appears where that provider is configured.
The provider must have verified your primary email address.

- **Your first time with an existing Profile.** Linking requires emailed
  sign-in codes and is unavailable on password-only installations.
  If emailed codes are available, use the provider
  with the same email address as your Profile. Back on the dashboard,
  request the emailed code and complete sign-in in the same browser to
  finish linking.
- **Your first time with a new email address.** If public registration
  is open, this creates a Profile and an Organization, confirms your
  email and links the provider.
- **On later visits.** The link uses your provider ID, so it still works
  if you change your email address at GitHub or GitLab.

If two-factor authentication is enabled, enter your authenticator code
when asked. If you started from a CLI or app approval page, the browser
takes you back to it after sign-in.

## Managing linked sign-ins

To add a link to your Profile, start with **Continue with GitHub** or
**Continue with GitLab** on the sign-in page and complete the emailed step
above. To review or remove a link, open **Profile → Security → Signed in
with GitHub or GitLab**, choose **Remove**, and confirm.

Removing a link ends your other sessions that used that provider. Your
current browser stays signed in. An installation that can't email sign-in
codes keeps your last provider link. Resetting your password clears all
GitHub and GitLab links, so follow the first-time steps to link them again.

For giving Projects access to GitHub or GitLab, see [Repositories](repositories).
For another way to sign in, see [CLI sign-in](cli#signing-in) or
[Signing in apps](sign-in).
