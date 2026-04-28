-- vp-rotate.lua
-- Rotate the current video at runtime. Useful for clips recorded in portrait
-- where the camera flipped orientation mid-take.
--
--   Ctrl+r       → rotate +90° (cycles 0 → 90 → 180 → 270 → 0)
--   Ctrl+Shift+r → rotate -90°
--
-- The rotation is set via mpv's `video-rotate` property, which is applied by
-- the video filter chain — no re-encode, takes effect immediately.

local function normalize(deg)
    return ((deg % 360) + 360) % 360
end

local function rotate_by(delta)
    local current = mp.get_property_number("video-rotate", 0)
    local next_deg = normalize(current + delta)
    mp.set_property_number("video-rotate", next_deg)
    mp.osd_message(string.format("旋轉 %d°", next_deg), 1.5)
end

mp.add_forced_key_binding("Ctrl+r", "vp-rotate-cw",  function() rotate_by(90)  end)
mp.add_forced_key_binding("Ctrl+R", "vp-rotate-ccw", function() rotate_by(-90) end)
