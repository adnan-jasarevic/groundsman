import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FeedbackStore } from '../feedback/feedback-store';

/** What happens to someone's data. Linked from where they sign in, and given to Google as the privacy notice. */
@Component({
  selector: 'app-privacy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `<div class="guide">
    <header class="topbar">
      <h1>Privacy</h1>
      <a class="btn" routerLink="/guide">Back to the guide</a>
    </header>
    <div class="guide-text privacy">
      <article class="guide-topic">
        <h2>Without an account</h2>
        <p>
          Your saves and settings stay in your browser. Groundsman has no ads and no tracking, and
          doesn’t receive your squad.
        </p>
      </article>
      <article class="guide-topic">
        <h2>With an account</h2>
        <p>An account is optional. If you sign in with Google, Groundsman stores:</p>
        <ul>
          <li>Your email address, to show which account you’re signed in with.</li>
          <li>The number Google uses for your account, to recognise you next time.</li>
          <li>
            Your saves with their depth charts, shortlists and notes, to bring them to your other
            devices.
          </li>
          <li>
            A cookie that keeps you signed in for up to 90 days after you last used Groundsman.
          </li>
        </ul>
        <p>
          Groundsman asks Google for your email address and nothing else. It never sees your
          password and can’t open your mail, contacts or files.
        </p>
      </article>
      <article class="guide-topic">
        <h2>Who can see it</h2>
        <p>
          Your data is used for syncing and nothing else. It isn’t sold, shared or used for ads.
          It’s stored with Cloudflare, which runs the website and its database. The person who runs
          Groundsman could look into that database, so don’t put anything in a save that you want
          nobody else to read.
        </p>
      </article>
      <article class="guide-topic">
        <h2>Deleting it</h2>
        <p>
          A save you delete everywhere is removed from your account at once. Delete account, on the
          Saves &amp; backup screen, removes your account and every save in it. Cloudflare can
          restore the database to an earlier moment for up to 7 days, so deleted data can last that
          long there. The saves in your browsers stay until you delete them.
        </p>
      </article>
      <article class="guide-topic">
        <h2>Questions and feedback</h2>
        <p>
          Ask with
          <button
            type="button"
            class="text-btn"
            aria-haspopup="dialog"
            (click)="feedback.open($event.currentTarget)"
          >
            Send feedback
          </button>
          or on
          <a href="https://github.com/adnan-jasarevic/groundsman/issues" rel="noopener">GitHub</a>.
          What you write on GitHub is public.
        </p>
        <p>
          Send feedback only writes a message, which you pass on yourself. It adds the version, the
          screen, your browser, the window size and the theme, unless you untick them, and nothing
          from your saves or account.
        </p>
      </article>
      <p class="guide-note">Last changed on 1 January 2027.</p>
    </div>
  </div>`,
})
export class PrivacyPage {
  protected readonly feedback = inject(FeedbackStore);
}
