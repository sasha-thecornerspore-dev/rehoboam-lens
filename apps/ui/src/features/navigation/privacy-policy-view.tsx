import { PrivacyPolicyProcessing } from "./privacy-policy-processing";
import { PrivacyPolicyRights } from "./privacy-policy-rights";

const PrivacyPolicyView = () => (
  <section
    aria-labelledby="privacy-policy-title"
    className="privacy-policy-view"
  >
    <article className="privacy-policy-view__panel">
      <h1 className="privacy-policy-view__title" id="privacy-policy-title">
        Rehoboam Lens Privacy Policy
      </h1>
      <p className="privacy-policy-view__intro">
        Last updated: December 9, 2026. This privacy policy explains how the
        Rehoboam Lens application processes personal data when you use it.
        Rehoboam Lens does not offer user accounts, checkout, newsletters, or
        contact forms, and we do not ask you to submit your name, email address,
        or other directly identifying information.
      </p>
      <p className="privacy-policy-view__intro">
        Most of the app only displays information. Two features send something
        away from your device, and both are opt-in: the console, which answers
        questions about the events on the ring using a language model, and its
        voice input, which uses your browser&rsquo;s own speech recognition. The
        sections below describe exactly what each one sends and to whom. If you
        never open the console, neither applies to you.
      </p>

      <section className="privacy-policy-view__section">
        <h2 className="privacy-policy-view__section-title">Data Controller</h2>
        <p className="privacy-policy-view__paragraph">
          Controller: Jeffrey M. Schatz
          <br />
          Contact email:{" "}
          <a href="mailto:thecornerspore@gmail.com">thecornerspore@gmail.com</a>
        </p>
      </section>

      <PrivacyPolicyProcessing />
      <PrivacyPolicyRights />
    </article>
  </section>
);

export { PrivacyPolicyView };
