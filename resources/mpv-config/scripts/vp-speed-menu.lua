-- vp-speed-menu.lua
-- Compact YouTube-style speed picker — ASS overlay anchored to bottom-right
-- of the mpv window (above the uosc controls bar). Click an item to set
-- speed; click outside or press ESC to close.


local SPEEDS = { 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0 }

local ITEM_W       = 120
local ITEM_H       = 30
local POPUP_PAD    = 6
local RIGHT_INSET  = 16
local BOTTOM_INSET = 96

local overlay = nil
local active = false
local last_mouse = nil
local hover_index = 0

local function format_label(s)
    if s == math.floor(s) then return string.format("%dx", s) end
    return string.format("%gx", s)
end

-- Coordinates are kept as integers so string.format("%d", ...) doesn't choke
-- in strict Lua. math.floor handles the .h/2 vertical centering case below.
local function get_layout()
    local osd_w = mp.get_property_native("osd-width") or 0
    local osd_h = mp.get_property_native("osd-height") or 0
    if osd_w <= 0 or osd_h <= 0 then return nil end

    local total_h = #SPEEDS * ITEM_H + POPUP_PAD * 2
    local total_w = ITEM_W + POPUP_PAD * 2
    local right = osd_w - RIGHT_INSET
    local bottom = osd_h - BOTTOM_INSET
    local left = right - total_w
    local top = bottom - total_h

    local items = {}
    for i = 1, #SPEEDS do
        items[i] = {
            x = left + POPUP_PAD,
            y = top + POPUP_PAD + (i - 1) * ITEM_H,
            w = ITEM_W,
            h = ITEM_H
        }
    end
    return {
        box = { x = left, y = top, w = total_w, h = total_h },
        items = items
    }
end

local function point_in_rect(p, r)
    return p ~= nil and r ~= nil
        and p.x >= r.x and p.x <= r.x + r.w
        and p.y >= r.y and p.y <= r.y + r.h
end

local function ensure_overlay()
    if overlay == nil then
        overlay = mp.create_osd_overlay("ass-events")
        overlay.id = 4011
        -- Pin the ASS coordinate system to the actual OSD pixel size so
        -- positions we compute from osd-width/osd-height land where we expect.
        -- Without this, libass uses its default 1280x720 PlayRes and our
        -- pos() values get scaled to the wrong place on a larger video.
        overlay.res_x = mp.get_property_native("osd-width") or 0
        overlay.res_y = mp.get_property_native("osd-height") or 0
    end
    return overlay
end

-- Builds one ASS event string. All numeric values pre-floored to integers.
local function rect_event(x, y, w, h, fill_bgr_hex, alpha_hex)
    return string.format(
        "{\\an7\\pos(%d,%d)\\bord0\\1c&H%s&\\alpha&H%s&\\p1}m 0 0 l %d 0 %d %d 0 %d{\\p0}",
        math.floor(x), math.floor(y), fill_bgr_hex, alpha_hex,
        math.floor(w), math.floor(w), math.floor(h), math.floor(h)
    )
end

local function text_event(x, y, anchor, fs, color_bgr_hex, bold, msg)
    return string.format(
        "{\\an%d\\pos(%d,%d)\\fs%d\\bord3\\3c&H000000&\\1c&H%s&\\b%d}%s",
        anchor,
        math.floor(x), math.floor(y),
        fs, color_bgr_hex, bold, msg
    )
end

local function draw()
    local ov = ensure_overlay()
    if not active then
        if ov.data ~= "" then ov.data = ""; ov:update() end
        return
    end
    local layout = get_layout()
    if not layout then
        mp.commandv("print-text", "vp-speed-menu: draw skipped, no layout")
        return
    end
    local current = mp.get_property_native("speed") or 1.0
    local parts = {}

    -- Background panel: nearly opaque dark grey so the panel shape is visible
    -- even on similarly-toned video frames.
    parts[#parts + 1] = rect_event(layout.box.x, layout.box.y, layout.box.w, layout.box.h, "1a1a1a", "20")

    for i, s in ipairs(SPEEDS) do
        local r = layout.items[i]
        local is_active = math.abs(current - s) < 0.01
        local is_hover = (hover_index == i)
        if is_hover then
            -- Indigo highlight, ~80% opaque.
            parts[#parts + 1] = rect_event(r.x, r.y, r.w, r.h, "F16363", "30")
        elseif is_active then
            -- Subtle grey for the current speed, ~80% opaque.
            parts[#parts + 1] = rect_event(r.x, r.y, r.w, r.h, "3a3a3a", "30")
        end
        local fg = (is_hover or is_active) and "FFFFFF" or "DCDCDC"
        parts[#parts + 1] = text_event(r.x + 14, r.y + r.h / 2, 4, 18, fg,
            is_active and 1 or 0, format_label(s))
        if is_active then
            parts[#parts + 1] = text_event(r.x + r.w - 14, r.y + r.h / 2, 6, 14,
                "BFBFBF", 0, "目前")
        end
    end

    ov.data = table.concat(parts, "\n")
    ov:update()
end

local function unbind_keys()
    pcall(mp.remove_key_binding, "vp-speed-click")
    pcall(mp.remove_key_binding, "vp-speed-esc")
end

local function close()
    if not active then return end
    active = false
    hover_index = 0
    unbind_keys()
    draw()
end

local function on_click()
    if not active then return end
    local layout = get_layout()
    local mouse = last_mouse or mp.get_property_native("mouse-pos")
    if not layout or not mouse then return end
    if not point_in_rect(mouse, layout.box) then close(); return end
    for i, r in ipairs(layout.items) do
        if point_in_rect(mouse, r) then
            mp.commandv("set", "speed", tostring(SPEEDS[i]))
            close()
            return
        end
    end
end

mp.observe_property("mouse-pos", "native", function(_, val)
    last_mouse = val
    if not active then return end
    local layout = get_layout()
    if not layout or not val then return end
    local new_hover = 0
    for i, r in ipairs(layout.items) do
        if point_in_rect(val, r) then new_hover = i; break end
    end
    if new_hover ~= hover_index then
        hover_index = new_hover
        draw()
    end
end)

mp.register_script_message("vp-speed-show", function()
    if active then close(); return end
    active = true
    hover_index = 0
    mp.add_forced_key_binding("MBTN_LEFT", "vp-speed-click", on_click)
    mp.add_forced_key_binding("ESC", "vp-speed-esc", close)
    draw()
end)

mp.register_event("file-loaded", close)
mp.register_event("end-file", close)
