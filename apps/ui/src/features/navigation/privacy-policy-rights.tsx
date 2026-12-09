/**
 * The recipients, retention and rights half of the privacy policy.
 *
 * Paired with `privacy-policy-processing.tsx`; see the note there for why the
 * policy is split across three files rather than one.
 */
const PrivacyPolicyRights = () => (
  <>
    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">Who Receives Data</h2>
      <p className="privacy-policy-view__paragraph">Data can be received by:</p>
      <ol className="privacy-policy-view__list">
        <li>The operator of this application.</li>
        <li>
          Cloudflare, which provides hosting, content delivery, security
          filtering, analytics and the Workers AI inference service used by the
          console.
        </li>
        <li>
          Your browser vendor, if you use voice input, for the purpose of
          transcribing the audio your browser captures.
        </li>
      </ol>
      <p className="privacy-policy-view__paragraph">
        We do not sell personal data. We do not share visitor data for
        third-party advertising.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        International Transfers
      </h2>
      <p className="privacy-policy-view__paragraph">
        Cloudflare operates a global network. As a result, limited technical
        data related to requests, security, analytics and console inference can
        be processed in countries outside your home country, including outside
        the EEA.
      </p>
      <p className="privacy-policy-view__paragraph">
        Where transfers occur outside the EEA, we rely on safeguards such as the
        EU Standard Contractual Clauses (SCCs) as reflected in
        Cloudflare&rsquo;s customer Data Processing Addendum (DPA).
      </p>
      <p className="privacy-policy-view__paragraph">
        Voice transcription, where you use it, is a transfer carried out by your
        browser to its vendor, outside our control and covered by that
        vendor&rsquo;s own policy and safeguards.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">Retention</h2>
      <p className="privacy-policy-view__paragraph">
        We keep data only for as long as needed for the purposes described
        above:
      </p>
      <p className="privacy-policy-view__paragraph">
        Where analytics are enabled, Cloudflare Web Analytics reports are
        available for up to 6 months in the Cloudflare dashboard. Security and
        event logs are retained according to the Cloudflare service tier and
        configuration in use for this app.
      </p>
      <p className="privacy-policy-view__paragraph">
        Console questions and replies are not stored by this app. The transcript
        lives in your browser tab and is gone when you clear it, close the panel
        or leave the page. Diagnostic logs record that a console request
        occurred and its size, not its content. Any retention by Cloudflare of
        data passing through the inference service is governed by
        Cloudflare&rsquo;s own terms for that service.
      </p>
      <p className="privacy-policy-view__paragraph">
        Because the app does not maintain user accounts, it does not keep a user
        profile or customer record for you.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        Your Data Protection Rights
      </h2>
      <p className="privacy-policy-view__paragraph">
        If the GDPR applies to you, you may have the right to:
      </p>
      <ol className="privacy-policy-view__list">
        <li>Access the personal data processed about you.</li>
        <li>Request correction of inaccurate personal data.</li>
        <li>Request deletion of personal data, where applicable.</li>
        <li>Request restriction of processing, where applicable.</li>
        <li>
          Object to processing based on legitimate interests, where applicable.
        </li>
        <li>Request data portability, where applicable.</li>
        <li>Lodge a complaint with your local supervisory authority.</li>
      </ol>
      <p className="privacy-policy-view__paragraph">
        Because the app does not maintain an account system, rights requests
        generally must be handled based on technical request data held by
        service providers, if any. There is no stored console history for us to
        produce or delete, which also means we cannot retrieve a past exchange
        for you.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        Automated Decision-Making
      </h2>
      <p className="privacy-policy-view__paragraph">
        The app does not use automated decision-making or profiling to make
        decisions about you. Its automated processing is applied to news items
        &mdash; classifying their severity, category and location, and answering
        questions about them &mdash; not to visitors.
      </p>
      <p className="privacy-policy-view__paragraph">
        Cloudflare security systems can automatically evaluate requests for
        abuse prevention and can require a browser challenge before access is
        granted. This is used to protect the service, not to profile visitors
        for marketing or eligibility decisions.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        AI-Generated Content
      </h2>
      <p className="privacy-policy-view__paragraph">
        The events displayed in Rehoboam Lens are sourced from third-party news
        feeds and processed using artificial intelligence. AI processing may
        introduce errors, omissions, or misrepresentations of the original
        source material. The same applies to the console&rsquo;s replies, which
        are generated by a language model and may be wrong even when they read
        as confident.
      </p>
      <p className="privacy-policy-view__paragraph">
        Rehoboam Lens is not a news service. The content shown is provided for
        informational and demonstration purposes only and should not be relied
        upon for decision-making. We do not guarantee the accuracy,
        completeness, or timeliness of any content displayed or of any answer
        the console gives.
      </p>
      <p className="privacy-policy-view__paragraph">
        We are not responsible for the accuracy or reliability of third-party
        source content or for any consequences arising from reliance on
        AI-processed information presented in the app.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        Links To Other Sites
      </h2>
      <p className="privacy-policy-view__paragraph">
        If the app links to other websites, this privacy policy applies only to
        Rehoboam Lens. You should review the privacy policy of any external site
        you visit.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        Changes To This Policy
      </h2>
      <p className="privacy-policy-view__paragraph">
        We will update this page when this privacy policy changes. Material
        changes will be reflected by updating the &ldquo;Last updated&rdquo;
        date at the top of this document.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">Contact</h2>
      <p className="privacy-policy-view__paragraph">
        For privacy questions or to exercise your rights, contact the controller
        using the contact details listed above.
      </p>
    </section>

    <section className="privacy-policy-view__section">
      <h2 className="privacy-policy-view__section-title">
        Supervisory Authority
      </h2>
      <p className="privacy-policy-view__paragraph">
        If you believe your data protection concern has not been handled
        properly, you can contact your local data protection authority in the
        EU/EEA or the authority in your place of residence.
      </p>
    </section>
  </>
);

export { PrivacyPolicyRights };
