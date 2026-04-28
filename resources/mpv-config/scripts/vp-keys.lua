-- vp-keys.lua
-- Custom keyboard bindings that route through the host app's queue:
--   >       → next video in the queue (script-message vp-next)
--   <       → previous video in the queue (script-message vp-prev)
--   PGDWN   → next  (alternate)
--   PGUP    → previous  (alternate)
--
-- The host app receives these via the mpv JSON-IPC client-message event and
-- calls navigate('next' | 'prev'), which advances the queue and loads the
-- target video on the same mpv subprocess.

local function next_video()
    mp.commandv("script-message", "vp-next")
end

local function prev_video()
    mp.commandv("script-message", "vp-prev")
end

mp.add_forced_key_binding(">",     "vp-next-key",     next_video)
mp.add_forced_key_binding("<",     "vp-prev-key",     prev_video)
mp.add_forced_key_binding("PGDWN", "vp-next-pgdwn",   next_video)
mp.add_forced_key_binding("PGUP",  "vp-prev-pgup",    prev_video)
