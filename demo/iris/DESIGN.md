# Oath: a blood film

## First pass

A microscope slide of red cells introduces a wallet for test credentials.
Use marrow `#411326` for the work surface, vein `#691C38` for navigation,
artery `#B62849` and cell `#FF807E` in the illustration, plasma `#FFDB91`
for actions and focus, and light `#FFF2EF` for type. Use dark ink on plasma.

`ui.web` draws the system sans. Set Oath in bold at 64 to 96 px, with a
light 26 px line underneath. Use 32 px page titles, 21 px section titles,
16 px instructions and 14 px notes. Left-align the text and form fields.

```text
Wide welcome                 Narrow welcome       Wallet
[ Oath     ] [ Register ]    [ Oath  (cells) ]    [ Oath   ] [ Wallet      ]
[ (cells)  ] [ Sign in  ]    [ Register      ]    [ Wallet ] [ Credentials ]
                             [ Sign in       ]    [ Faber  ] [ Inbox       ]
```

## Review

A centred sign-in box against a dark field could belong to any password
manager. Instead, draw the concave centres of overlapping red blood cells
as displaced rings, like the O in Oath. Crop the same film to a strip on
credentials and to a small seal in the navigation. Leave other lists flat.
On a phone, fold the navigation into a menu above the work.

Show what each party receives before asking for consent. Name the action
first and put protocol names in the notes. Use a solid warning block with
an exclamation mark and a remedy, not a colour change. Keep focus visible
and the illustration still, including when the browser requests less motion.

## Inside: three studies

A credential moves through several hands but it must still be recognisable.
Make the same object recur at different scales instead of adding a logo to
every page. Keep text left-aligned. Try these compositions before choosing:

```text
A. Dark field             B. Light table         C. Sedimentation
  Oath   Wallet            Oath     Wallet        Wallet       Oath
   (    O    ) Faber          o   degree           | degree      |
  ( O     o   ) grade         o   transcript       | transcript  |
    (   )      licence        o   licence          | licence     |
  clear   clumped         clear  clumped          clear  blocked
```

In A, look down an eyepiece at three stained cells floating at different
depths. In B, a collection of illuminated slides pairs a personal stamp
with each credential. In C, stack the credentials as liquid layers in a
single graduated tube. Test the checks in the same language as each wallet.

The first interior copied the layout of an admin panel and made every
action equally loud. Reject that structure. Navigation should take one
line on a wide display and disappear into a menu on a phone. Give the
central object room, a seal that remains identifiable at pocket size and
one clear next action. A rejected result must differ in shape, not hue.

### Choice: the light table

The dark field lost depth at phone size, and its circles competed for
attention. The tube read as a stack of tickets. Keep a single credential
in focus, with the claims the verifier will receive below it.

Use B. The section title and a magnified specimen occupy a marrow field
beside a bright slide. On a phone crop the specimen and stack the two.
Set the title in the heaviest system face at 36 to 72 px. The fixed face
table in `ui.web` has system sans and monospace, not a custom font loader.
Use ink `#411326`, stain `#B62849`, cell `#FF807E`, light `#FFF7FA`,
wine `#691C38` and plasma `#FFDB91`. Keep pigment out of the reading area.

Use the credential or DID to place rings and granules. Leave only the
membrane after revocation. Give each verification check a clear or clotted
well and a spoken result. Use vessels for messages and a ridge pattern for
passkeys. Motion answers a decision, not the passage of time.

The host draws clipped two-stop gradients, alpha, rounded shapes, shadows,
scale and canvas curves. The triangle in the renderer study disappeared on
the 2D path and a custom material fell back to its plain fill. Avoid both.

### Composition review

| Surface | Weakest part of the first drawing | Revision |
| --- | --- | --- |
| Welcome | A timid crop for the largest cell | Bring it closer to the title. |
| Navigation | The menu covered the cell on a phone | Anchor it beside Oath. |
| Wallet | The pink button competed with the seal | Use type alone and magnify the hovered seal. |
| Consent | A title alone made similar credentials hard to tell apart | Repeat the seal beside the issuer. |
| Faber | Each catalogue entry started with another button | Lead with a bold, selectable title and an imprint. |
| Acme | The introduction repeated the page's purpose | Give the question or the checks the space instead. |
| DIDs | A wall of identifiers | Pair each with its own recognisable specimen. |
| Connections | A message and its sender looked unrelated | Group them and show a paired vessel for v2. |
| Account | A passkey looked like a session | Set a ridge signature beside the key name. |
| People | No correspondence with Account | Use the same portrait in both places. |

### Reading the slide with real data

| Surface | Weakest part of the second drawing | Revision |
| --- | --- | --- |
| Welcome | The passkey action crowded its label | Leave space beyond the estimated bold text width. |
| Navigation | A wall of bars hid the specimen | Keep the microscope in place and change just the slide. |
| Wallet | Consecutive degrees blended together | Separate rows with hairlines. Keep a checked revocation visible on return. |
| Consent | The lens showed the latest credential even when sharing another | Magnify the selected answer. |
| Faber | Titles had a black field and vanished in the list | Print them directly on the slide. Show the chosen specimen on hover. |
| Acme | Long checks ran off the phone screen | Wrap beside the well and give the reason a quiet line of its own. |
| DIDs | The edges of the copy labels were cut off | Reserve space on both sides of their text. |
| Connections | Machine timestamps dominated the message | Show the same UTC date and time as on the other pages. |
| Account | The rename label crowded the button | Size it for the actual key name and leave a margin. |
| People | The lens showed the administrator, not the selected person | Follow the highlighted or open account. |
