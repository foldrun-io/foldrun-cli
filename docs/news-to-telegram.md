# News to Telegram

An agent that reads the sites you choose, keeps the news that matches your
keywords, and sends you a digest on Telegram at the times you pick. You need
no code. It takes about five minutes.

## 1. Start it

On the first screen, **What do you want done?**, press **Open the form** under
**News to Telegram**. Later you find the same choice in the assistant (**Ask
AI**) and in the **New project** and **New flow** windows.

## 2. Fill in the form

| Field | What to enter |
|---|---|
| Sites | One address a line, such as `https://example.com`. For a long list, put the link to a Google Sheet instead |
| Keywords | Separated by commas. Leave it empty to get every new story |
| Send at | One to six times of day |
| Timezone | Yours is already chosen |
| Telegram bot token | Leave it empty if you do not have one yet |

Press **Create and preview** to see a digest straight away, or **Create** to
leave that for later. From now on it runs by itself at those times. If the
organization has no credits, the form says so at the top, and keeps what you
typed, except the token, while you add some.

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

## 4. Preview, then run it for real

**Preview** reads the sites, writes the digest and shows it in the panel.
Nothing is sent, and it works before you have a bot token. While it runs you
see which part it is at: reading the sources, writing the text, the last
check. You can close the panel and come back. A Preview uses a model, so it
costs credits as any run does; the cost is shown once it is known.

When the token is set, **Run it for real** does the same and sends you the
message. If either fails, the card says why in one line, and **Ask the
assistant** has it look into that run.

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

It first checks that your bot can write to you, so nothing is read or charged
when the token is wrong or nobody has pressed Start. Then it reads every site's news feed, or the headlines on its page when it has no
feed. It leaves out what it already went through and anything more than
three days old, so the evening digest does not repeat the morning's. When
nothing is new, the run completes and sends no message; its page still names the
sites that could not be read. Sites that cannot be
read are named at the end of the message (six at most, then how many more) and
never stop the others; if none can be read, the run fails and says why. A long
digest arrives as several messages, cut between two stories. Reading and sending are plain programs; only writing the digest uses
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
