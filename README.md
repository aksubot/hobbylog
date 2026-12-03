# Hobbylog

A small, static tracker for volleyball training, music practice, business work, sleep, nutrition, and hair care, designed for GitHub Pages. It works without an account and saves data in the current browser. Optionally connect a GitHub Gist to back up and sync your trackers across devices. The site root opens the Volleyball training plan.

The **Volleyball** page adds a configurable seven-day training template, one- or three-practice scheduling, a date-driven 21-day cycle, knee-readiness substitutions, and logs for training, jump reach, body weight, run pace, and protein. The progression engine reviews each supported exercise independently and offers a future-cycle proposal only after at least two consecutive successful exposures in the current cycle. Strength exposures must meet the prescribed sets and top-of-range reps at RPE 8 or lower; running must remain in the existing easy pace range at RPE 6 or lower. Every exposure also needs good technique, no reported pain, and good recovery. Week 3 deload logs do not qualify. Conservative starting increments are +2.5 kg for heavy lower-body compounds, +2.5 kg for other loaded lifts (+1 kg for dumbbells), +1.25 kg added load for pull-ups, and +2 minutes for easy running, capped at 60 minutes.

The **Overview** page charts monthly average workout effort (RPE) for the most recent 12 months from logged exercise and running ratings. Months without RPE data remain gaps in the line; effort is a workload measure, not a score that should always increase.

No proposed target is applied automatically: one explicit batch approval is required, and approved targets start in the next cycle. Each approval is retained in an append-only history. Knee restrictions and exercise technique blocks remain active until explicitly cleared after parent/guardian and coach review; they never expire just because time passes or soreness falls. Older logs remain readable, but records without quality data cannot count as successful progression exposures. Program settings, approval history, and logs are stored in the browser and included in the existing Gist backup and JSON export. The athlete profile is configured in `volleyball-plan.js`, which is part of the published site source; do not publish personal details unless you are comfortable with them being visible. This is a tracking template, not medical advice; minors should review training and loads with a parent/guardian and qualified coach.

Run the focused progression and storage tests with `node --test volleyball-progression.test.js`.

The **Music** page tracks piano and cello practice separately, including session duration, focus, and optional notes. The **Business** page keeps dated work logs for website making and candle recycling, with optional time spent and notes. The **Sleep** page logs bedtime and wake time, scoring Sunday–Thursday nights by closeness to 21:30 and 07:00. Friday and Saturday nights are flexible and do not count toward the strict score. The **Nutrition** page logs meals and water, and can estimate calories and macros from a small, offline list of common foods using typical servings from USDA FoodData Central SR Legacy. You choose the foods and servings; meal descriptions are not automatically interpreted, and recipes, brands, and actual portions can change the estimates. Weekly food-group variety is a prompt, not a micronutrient or adequacy measure. All trackers use the same local Gist connection; adding a new tracker preserves existing data.

## Publish on GitHub Pages

1. Push these files to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Choose **Deploy from a branch**, select the branch and `/ (root)` folder, then save.

## Connect a Gist

1. Create a GitHub personal access token with Gists permission. A classic token needs the `gist` scope; a fine-grained token needs access to Gists.
2. In Hobbylog, choose **Connect a Gist**, paste the token, and select **Connect & sync**.
3. Leave the Gist ID blank to create a new secret (unlisted) Gist, or enter an existing Hobbylog Gist ID to load it.

GitHub secret Gists are unlisted, not private: anyone with the Gist URL can view them. Don't store sensitive information in a Gist. The token is stored in this browser's local storage so the static site can call GitHub's API. It is not included in the published site files. Anyone with access to the same browser profile can use it; disconnect the Gist and revoke the token if that browser is shared or compromised. Tracker data is also kept in local storage on each device.
