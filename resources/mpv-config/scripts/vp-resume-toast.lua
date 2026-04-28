-- vp-resume-toast.lua
-- Receives `script-message-to vp-resume-toast offer <seconds>` from the host
-- app and shows a transient "從紀錄 0:30 繼續？" prompt at the bottom-left of
-- the mpv window. Auto-dismisses after a timeout. Bindings:
--   c             → seek to the saved position
--   x  /  ESC     → dismiss
--   click on box  → seek to the saved position
-- All bindings disappear on dismiss so they don't pollute mpv's normal input.


local TIMEOUT_S = 8.0
local BOX_W = 360
local BOX_H = 88
local BOX_MARGIN_X = 24
local BOX_MARGIN_Y_FROM_BOTTOM = 96  -- leave room above uosc bottom controls

local active = false
local saved_seconds = 0
local overlay = nil
local timer = nil
local last_mouse = nil

local function format_time(s)
    s = math.max(0, math.floor(s))
    local m = math.floor(s / 60)
    local sec = s % 60
    if m >= 60 then
        local h = math.floor(m / 60)
        local mm = m % 60
        return string.format("%d:%02d:%02d", h, mm, sec)
    end
    return string.format("%d:%02d", m, sec)
end

local function get_box_rect()
    local osd_h = mp.get_property_native("osd-height") or 0
    if osd_h <= 0 then return nil end
    return {
        x = BOX_MARGIN_X,
        y = osd_h - BOX_MARGIN_Y_FROM_BOTTOM - BOX_H,
        w = BOX_W,
        h = BOX_H
    }
end

local function point_in_rect(p, r)
    return p ~= nil and r ~= nil
        and p.x >= r.x and p.x <= r.x + r.w
        and p.y >= r.y and p.y <= r.y + r.h
end

local function draw()
    if overlay == nil then
        overlay = mp.create_osd_overlay("ass-events")
        overlay.id = 4012
        -- Pin ASS coord system to OSD pixel size so positions are honored
        -- (see vp-speed-menu.lua for the same fix).
        overlay.res_x = mp.get_property_native("osd-width") or 0
        overlay.res_y = mp.get_property_native("osd-height") or 0
    end
    if not active then
        overlay.data = ""
        overlay:update()
        return
    end
    local rect = get_box_rect()
    if not rect then return end

    -- ASS:
    --   {\an7\pos(x,y)} top-left anchor + position
    --   {\bord0\1c&H1f1f1f&\alpha&H30&} dark translucent fill
    --   {\p1} drawing-mode rectangle
    -- Then the text events on top.
    local bg = string.format(
        "{\\an7\\pos(%d,%d)\\bord0\\shad0\\1c&H1f1f1f&\\alpha&H40&\\p1}m 0 0 l %d 0 %d %d 0 %d{\\p0}",
        rect.x, rect.y, rect.w, rect.w, rect.h, rect.h
    )
    local title = string.format(
        "{\\an7\\pos(%d,%d)\\fs22\\bord2\\3c&H000000&\\1c&HFFFFFF&\\b1}從紀錄 {\\1c&HF16363&}%s{\\1c&HFFFFFF&} 繼續？",
        rect.x + 14, rect.y + 12,
        format_time(saved_seconds)
    )
    local hint = string.format(
        "{\\an7\\pos(%d,%d)\\fs16\\bord2\\3c&H000000&\\1c&HBFBFBF&}點擊或按 C 繼續     按 X / Esc 取消",
        rect.x + 14, rect.y + 50
    )
    overlay.data = bg .. "\n" .. title .. "\n" .. hint
    overlay:update()
end

local function unbind_keys()
    pcall(mp.remove_key_binding, "vp-resume-continue")
    pcall(mp.remove_key_binding, "vp-resume-dismiss")
    pcall(mp.remove_key_binding, "vp-resume-dismiss-esc")
    pcall(mp.remove_key_binding, "vp-resume-click")
end

local function dismiss()
    if not active then return end
    active = false
    if timer ~= nil then timer:kill(); timer = nil end
    unbind_keys()
    draw()
end

local function continue()
    if not active then return end
    mp.commandv("seek", tostring(saved_seconds), "absolute")
    dismiss()
end

local function on_click()
    if not active then return end
    local rect = get_box_rect()
    local mouse = last_mouse or mp.get_property_native("mouse-pos")
    if rect and mouse and point_in_rect(mouse, rect) then
        continue()
    end
end

mp.observe_property("mouse-pos", "native", function(_, val)
    last_mouse = val
end)

mp.register_script_message("vp-resume-offer", function(seconds_str)
    local s = tonumber(seconds_str)
    if not s or s <= 0 then return end
    if active then dismiss() end
    saved_seconds = s
    active = true

    -- Forced bindings override anything else (uosc / mpv defaults) for the
    -- duration of the prompt. We unbind on dismiss so other UI is unaffected.
    mp.add_forced_key_binding("c",   "vp-resume-continue", continue)
    mp.add_forced_key_binding("x",   "vp-resume-dismiss",  dismiss)
    mp.add_forced_key_binding("ESC", "vp-resume-dismiss-esc", dismiss)
    mp.add_forced_key_binding("MBTN_LEFT", "vp-resume-click", on_click)

    timer = mp.add_timeout(TIMEOUT_S, dismiss)
    draw()
end)

-- Drop the prompt across video changes / file load — the host app re-issues
-- the offer for each playback if it applies.
mp.register_event("file-loaded", dismiss)
mp.register_event("end-file", dismiss)
