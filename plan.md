# Drawlephone: Plan

**Drawlephone** (a pun on _draw_ and _telephone_) is a virtual version of Telestrations. Prompts and drawings are passed through a group, like the game Telephone, until each prompt has circled the whole group and returns to the player who started it.

## 1. Rooms and Lobby

- A host creates a room. Other players join by entering a **four-letter join code** and a **username** on the homepage.
- New players can join **between rounds**. Trying to join while a round is in progress is **rejected**.
- The **host starts the round** when everyone is ready.
- A round **cannot be started by a single player**.
- There are **no player limits**.
- If the host leaves (after the 30-second disconnect timeout, see section 5), the **next player is promoted to host**.

## 2. Prompt Selection

Everyone picks a prompt **simultaneously, before the round starts**.

- Each player is shown **5 random prompts** from a random prompt bank.
- **Unlimited reshuffles**: a player can reshuffle the 5 prompts as often as they like.
- A **"custom" button** lets the player enter any prompt of their choosing. Custom prompts are run through a **basic profanity filter**.
- Prompts are **not repeated** within a game session or round.

## 3. Gameplay

### Terms

- **Round:** the process of sending every player's prompt/drawing through the entire group until it returns to them with a final guess.
- **Sub-round:** a single step in a chain, where a player either draws the previous player's prompt or guesses a prompt from the previous player's drawing.
- **Chain:** one player's prompt and everything done to it. There is one chain per player, and **all chains run in parallel**.
- **Queue:** each player has their own queue of incoming steps waiting for them to complete.

### Pass order

- The pass order is **shuffled at the start of each round**.
- When a player submits a drawing or guess, it is passed to the **next player in that order**.

### Queues and advancing

- A player can **submit their drawing or guess at any time**. It goes straight into the **next player's queue**.
- Players do **not** wait for everyone else to finish a sub-round before continuing.
- A player's queue can **grow to multiple sub-rounds' worth of items**.
- Queues follow **FIFO** (first in, first out), so the order stays intact: a player always works on the oldest item in their queue first.
- If a player's queue is **empty**, they **wait until something arrives**.
- Sub-rounds have **no timer**. The exception is a disconnected player (see section 5).

### Alternation

Play alternates between draw and guess within each chain. Each chain has one step per player (N players = N steps).

| Players  | Step 1                                                                                                   | Then                    |
| -------- | -------------------------------------------------------------------------------------------------------- | ----------------------- |
| **Even** | The player draws the prompt they chose, and the drawing goes into the next player's queue to be guessed. | Guess, draw, guess, ... |
| **Odd**  | The player simply chooses a prompt, and the prompt goes into the next player's queue to be drawn.        | Draw, guess, draw, ...  |

In both cases the final step of every chain is a guess.

## 4. Drawing Canvas

- Supports **mouse and touch**.
- **Brush size** control.
- **Eraser**.
- **Undo**.
- **Clear**.
- **Black only**, with no additional colors.
- Drawings are stored as **stroke data** rather than bitmaps.

## 5. Disconnects and Rejoining

- Each player is issued a **session token** so they can rejoin the room.
- If a player is disconnected for **30 seconds**, their step is **skipped**: their queue is **forwarded directly to the next player**, so they don't hold up the other players' chains.
- A skipped step is recorded as **blank** in the chain. Blank steps are skipped during the reveal (see section 6).
- When a skip forwards content, the next player's action follows the content type they receive (drawing -> guess, text -> draw) so chains stay coherent even if the original alternation pattern is disrupted.
- If the host is disconnected for 30 seconds, the **next player is promoted to host**.

## 6. Reveal Phase

The reveal starts **only after every chain is complete**.

- Players reveal **one at a time, in the same order as the pass order** for that round.
- Each player reveals their **whole chain** before the next player begins.
- **Blank (skipped) steps are skipped** during the reveal, as if the chain were shorter.
- The **original player** (owner of the chain being shown) controls their reveal. A connected player can choose to:
  - **Auto-play** the reveal, or
  - **Manually advance** each step, with **no timer**.
- Each prompt or drawing in the chain is **displayed on every player's device, in step with the original player's device**.
- **Auto-play** timing is **5 seconds** per prompt and **10 seconds** per drawing.
- If the original player is disconnected, their chain **auto-plays** using the same timing.

### After the reveal

- Once every player has revealed their chain, everyone **returns to the lobby**.
- From the lobby, players can **start a new round with the same players** or **quit**.

## 7. Tech Stack

- **Backend:** Node.js with Express.
- **Frontend:** Vue 3, in plain JavaScript (no TypeScript).
- **Realtime:** WebSockets via **Socket.IO**, used for queue updates and reveal stepping.
- **Deployment:** everything is wrapped in Docker containers.
- **HTTPS:** the game will run on HTTPS eventually, so it must work over `wss://`. The client connects to the same origin it was loaded from, through the nginx proxy, so the connection follows the page's protocol. TLS will be terminated at nginx.

### Container Setup

**Containers**

- **Backend:** Node/Express plus the WebSocket server. It holds all game state and is authoritative.
- **Frontend:** the Vue app built to static files and served by nginx, using a multi-stage Dockerfile so the final image has no build tooling.

**docker-compose**

- A single compose file starts both containers with one command.
- nginx also acts as the **reverse proxy**. The browser talks to one address, and nginx forwards the WebSocket path (for example `/ws`) to the backend with the upgrade headers set. This avoids cross-origin issues.

**Dev and production**

- **Dev:** a compose override mounts source as volumes and enables hot reload (Vite for Vue, a file watcher for Node).
- **Production:** the multi-stage builds, with no mounted source.

**Single backend instance**

- Room state, queues, and session tokens are held in memory, so the backend runs as **exactly one container**. Running several copies would split rooms between them.
- A backend restart ends active rooms. There are no saved games.

**Configuration**

- Environment variables control the port, the 30-second disconnect timeout, and the reveal auto-play timings (5s per prompt, 10s per drawing), so they can change without a rebuild.

**Bundled data**

- The prompt bank and the profanity word list ship inside the backend image.

**Node version and health check**

- The Node base image version is pinned.
- The backend exposes a simple health endpoint so compose can tell when it is ready.

## 8. Out of Scope (for now)

- Scoring
- Reactions
- Voting
- Sub-round timers (other than the 30-second disconnect timeout)
- Player limits
- Additional drawing colors
