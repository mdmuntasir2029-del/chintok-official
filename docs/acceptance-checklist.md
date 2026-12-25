# Admin panel: the owner's run-through (Milestone 3)

One pass through everything the admin panel does, on the live site (chintok.vercel.app). It takes about 45 minutes. Tick each line as it works. When a line fails, write down what you saw next to it and stop there. Nothing here changes the archive.

Before you start:
- Migration `0011_scheduled_settle.sql` ran on the live database on 2026-12-25: nothing to do there.
- The same list, with tick boxes, is the Claude doc "Admin panel run-through (Milestone 3)".
- Sign in at `/admin/` as the Super Admin, with the authenticator code.
- Keep a second browser window open on the live site, signed out, so you see what visitors see.

## 1. Signing in and accounts
- [ ] Signing in asks for the authenticator code, and a wrong code is refused.
- [ ] **Users** lists the staff. Inviting a test Author sends an email, and the link in it sets a password.
- [ ] Signed in as that Author, Global settings, Menus, Page sections and Users are missing from the menu.
- [ ] **Account > Sign out everywhere** signs you out of the panel on every device, this one included.

## 2. Global settings and menus
- [ ] Change the contact email, then press **Save as draft only**. The signed-out window still shows the old one.
- [ ] Press **Publish now**. The new email shows in the signed-out window within a few seconds (reload it).
- [ ] **Menus**: add a footer link to `#news`, publish the menus, and it shows in the footer. Delete it again.

## 3. Page sections and the notice bar
- [ ] **Page sections > FAQ**: reword one answer and publish it. It shows on `#faq`.
- [ ] Add one question of your own, publish it, and it shows before "Is this an official site?". Take it out again.
- [ ] Hide "Where to start" on the home page. It is gone from the signed-out window within a few seconds. Show it again.
- [ ] Write a notice bar ("Test notice"), publish it, close it in the signed-out window, then press **Back to the built-in wording**.

## 4. News and scheduling
- [ ] **News > Write a post**: a title, a short body with a heading and a link, and a cover picture from Media. Save it.
- [ ] **Preview** opens the site with a dark bar saying **Draft preview**, and the post is in it. **See the live site** leads back, and the post is not there.
- [ ] **Schedule** the post for 5 minutes from now. **Scheduled** in the menu lists it, with its time and "in 5 minutes".
- [ ] Change the post's title and save. The editor says the change is not included in the scheduled version.
- [ ] Wait the 5 minutes. The post shows in the signed-out window with today's date, under its first title.
- [ ] Open **Scheduled** again: the list is empty. In News the post says "Published, changes not yet live" because of the later title change. **Publish now** puts the new title on the site.
- [ ] Schedule a second post for tomorrow, then use **Change the time** and **Cancel** on the Scheduled screen. Delete that post.

## 5. Corrections
- [ ] **Corrections**: find a paper, add a note, and publish it. "Correction: ..." shows on that paper's row on `#papers`.
- [ ] **Download corrections (CSV)** downloads a file listing it. Delete the correction.

## 6. What visitors send
- [ ] On the live site, press "Report a mistake" on a problem and send a test report. It shows in **Visitor reports**. Mark it **Not a fault**.
- [ ] Send a test paper from the About page's form. It shows in **Sent papers**.
- [ ] **Stats** shows the day's visits and sign-ups.

## 7. The record
- [ ] **Audit log** lists what you did above, with your name, including "published" for the scheduled post.
- [ ] A post's **Saved versions** lists its saves, and **Restore** brings an earlier one back as the draft.

## 8. On a phone
- [ ] Open `/admin/` on a phone. Every screen fits the width, and the dialogs (Close without saving, Schedule) can be answered with a thumb.

When every line is ticked, Milestone 3 is done. Tell Claude which lines failed, if any, with what you saw.
