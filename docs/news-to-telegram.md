# News to Telegram

An agent that reads the sites you choose, keeps the news that matches your
keywords, and sends you a digest on Telegram at the times you pick. You need
no code. It takes about five minutes.

## 1. Start it

Open the assistant with **Ask AI** and choose **News to Telegram**. The same
choice is in the **New project** and **New flow** windows.

## 2. Fill in the form

| Field | What to enter |
|---|---|
| Sites | One address a line, such as `https://example.com`. For a long list, put the link to a Google Sheet instead |
| Keywords | Separated by commas. Leave it empty to get every new story |
| Send at | One to six times of day |
| Timezone | Yours is already chosen |
| Telegram bot token | Leave it empty if you do not have one yet |

Press **Create**. From now on it runs by itself at those times.

### Using a Google Sheet

Put one site in each row. In the sheet, press **Share** and set **General
access** to **Anyone with the link**; a sheet published to the web works too.
A column headed `Keywords` adds its words to yours. The sheet is read again on
every run, so you change the list there and nowhere else. The link opens one
tab: copy it while the right tab is showing.

## 3. Get a bot token

1. In Telegram, search for **@BotFather** (the one with the blue tick) and
   press **Start**.
2. Send `/newbot`. Send a name for your bot, then a username that ends in
   `bot`.
3. Copy the token from BotFather's answer into the **Finish setup** card and
   press **Save**. It goes to the project's [secrets](secrets), not to the
   chat.
4. Open your new bot from the link in the same answer and press **Start**.
   A bot cannot write to you before that.

You do not need a chat id: on its first run the agent finds the person who
pressed Start, and keeps it for the next runs.

## 4. Test run

Press **Test run**. It reads the sites and sends you a real message. If it
fails, the card says why, and **Find out why** asks the assistant to look.

| It says | Do this |
|---|---|
| The Google Sheet is private | Share it as "Anyone with the link" |
| There is no Google Sheet at that link | Copy the address again from the open sheet |
| The Telegram bot token holds a file path | It was saved as another type of secret. Enter it again in the card |
| The Telegram bot token is limited to certain sites | Enter it again in the card, which removes the limit |
| Telegram does not know this bot token | Copy the token again from BotFather |
| Nobody has pressed Start in the bot | Open the bot, press **Start**, and run it again |
| bot was blocked by the user | Unblock the bot in Telegram, press **Start**, and run it again. The digest is never sent to anyone else instead |
| chat not found | Open the bot, press **Start**, and run it again |
| The saved Telegram chat cannot be read | Delete `state/telegram-chat.json`, press **Start** in the bot, and run it again |

## What it does each time

It reads every site's news feed, or the headlines on its page when it has no
feed. It leaves out what it already went through and anything more than
three days old, so the evening digest does not repeat the morning's. A site that cannot be read is counted at the end of the
message and never stops the others; if none can be read, the run fails and
says why. Reading and sending are plain programs; only writing the digest uses
a model, so that is the part of a run that costs tokens.

It reads up to 300 sites. A site that builds its page in the browser and has
no feed may show no headlines.

## Changing it

Ask the assistant, for example "send it at 7 in the morning too" or "write
shorter". The files are ordinary ones you can edit: the flow
`flows/news.md`, the lists `knowledge/news-sites.md` and
`knowledge/news-keywords.md`, and what the digest looks like in
`agents/news-writer/agent.md`. To send it to someone else, delete
`state/telegram-chat.json` and have that person press **Start** in the bot.
