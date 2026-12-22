//! Turns raw key events into shortcut presses and releases.
//!
//! Used instead of handy-keys' own `HotkeyManager`, which only fires when the
//! main key goes down while the modifiers are already held. People press both
//! at once, and whichever finger lands first shouldn't matter, so here the
//! modifiers may also arrive just after the main key.

use handy_keys::{BlockingHotkeys, Hotkey, Key, KeyEvent, Modifiers};
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

/// How long after the main key the modifiers may still complete a shortcut.
/// Long enough for fingers landing unevenly, short enough that a key someone
/// is already holding doesn't turn a later Ctrl into a shortcut.
const KEY_FIRST_WINDOW: Duration = Duration::from_millis(250);

/// A shortcut that was just pressed or released.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShortcutEvent {
    pub binding_id: String,
    pub is_pressed: bool,
    /// Windows would take the coming release of Win or Alt for a lone tap and
    /// open a menu, because the main key went down before it. The listener only
    /// prevents that when it hides the main key.
    pub opens_menu: bool,
}

pub struct ShortcutMatcher {
    hotkeys: HashMap<String, Hotkey>,
    pressed: HashSet<String>,
    /// The main key held down last, and when it went down (not its repeats).
    held_key: Option<(Key, Instant)>,
    /// Combinations the listener hides from other apps.
    blocking: BlockingHotkeys,
}

impl ShortcutMatcher {
    pub fn new(blocking: BlockingHotkeys) -> Self {
        Self {
            hotkeys: HashMap::new(),
            pressed: HashSet::new(),
            held_key: None,
            blocking,
        }
    }

    pub fn register(&mut self, binding_id: &str, hotkey: Hotkey) -> Result<(), String> {
        if self.hotkeys.values().any(|existing| *existing == hotkey) {
            return Err(format!("Hotkey already registered: {hotkey}"));
        }
        // A binding moved to a new combination must not leave the old one hidden.
        self.unregister(binding_id);
        self.hotkeys.insert(binding_id.to_string(), hotkey);
        self.set_blocked(hotkey, true);
        Ok(())
    }

    pub fn unregister(&mut self, binding_id: &str) {
        self.pressed.remove(binding_id);
        if let Some(hotkey) = self.hotkeys.remove(binding_id) {
            self.set_blocked(hotkey, false);
        }
    }

    pub fn process(&mut self, event: &KeyEvent, now: Instant) -> Vec<ShortcutEvent> {
        if event.is_key_down {
            self.key_down(event, now)
        } else {
            self.key_up(event)
        }
    }

    fn key_down(&mut self, event: &KeyEvent, now: Instant) -> Vec<ShortcutEvent> {
        if let Some(key) = event.key {
            if self.held_key.map(|(held, _)| held) != Some(key) {
                self.held_key = Some((key, now));
            }
        }
        // Only a modifier can complete a shortcut whose main key came first.
        let key_first = match (event.key, self.held_key) {
            (None, Some((key, since))) if now.duration_since(since) <= KEY_FIRST_WINDOW => {
                Some(key)
            }
            _ => None,
        };

        let hits: Vec<(String, Hotkey, bool)> = self
            .hotkeys
            .iter()
            .filter(|(id, hotkey)| {
                !self.pressed.contains(*id) && hotkey.modifiers.matches(event.modifiers)
            })
            .filter_map(|(id, hotkey)| {
                if hotkey.key == event.key {
                    Some((id.clone(), *hotkey, false))
                } else if key_first.is_some() && hotkey.key == key_first {
                    Some((id.clone(), *hotkey, true))
                } else {
                    None
                }
            })
            .collect();

        hits.into_iter()
            .map(|(binding_id, hotkey, key_came_first)| {
                if key_came_first {
                    // The app already saw this key go down, so it has to see it
                    // come up too, or the key stays held as far as it knows.
                    self.set_blocked(hotkey, false);
                }
                self.pressed.insert(binding_id.clone());
                ShortcutEvent {
                    binding_id,
                    is_pressed: true,
                    opens_menu: key_came_first
                        && hotkey.modifiers.intersects(Modifiers::CMD | Modifiers::OPT),
                }
            })
            .collect()
    }

    /// A shortcut ends when its main key comes up, or when the modifiers no
    /// longer match. A modifier event that still matches doesn't end it.
    fn key_up(&mut self, event: &KeyEvent) -> Vec<ShortcutEvent> {
        if event.key.is_some() && self.held_key.map(|(held, _)| held) == event.key {
            self.held_key = None;
        }

        let released: Vec<(String, Hotkey)> = self
            .hotkeys
            .iter()
            .filter(|(id, hotkey)| {
                self.pressed.contains(*id)
                    && match event.key {
                        Some(_) => hotkey.key == event.key,
                        None => !hotkey.modifiers.matches(event.modifiers),
                    }
            })
            .map(|(id, hotkey)| (id.clone(), *hotkey))
            .collect();

        released
            .into_iter()
            .map(|(binding_id, hotkey)| {
                self.pressed.remove(&binding_id);
                self.set_blocked(hotkey, true);
                ShortcutEvent {
                    binding_id,
                    is_pressed: false,
                    opens_menu: false,
                }
            })
            .collect()
    }

    fn set_blocked(&self, hotkey: Hotkey, blocked: bool) {
        // The set is only ever inserted into or removed from, so it's still
        // sound after a panic elsewhere.
        let mut set = self
            .blocking
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if blocked {
            set.insert(hotkey);
        } else {
            set.remove(&hotkey);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use handy_keys::Modifiers;
    use std::sync::{Arc, Mutex};

    const CTRL: Modifiers = Modifiers::CTRL_LEFT;

    fn event(modifiers: Modifiers, key: Option<Key>, is_key_down: bool) -> KeyEvent {
        KeyEvent {
            modifiers,
            key,
            is_key_down,
            changed_modifier: None,
        }
    }

    /// A matcher with Left Ctrl + Space, and a way to feed it events by time.
    struct Rig {
        matcher: ShortcutMatcher,
        hotkey: Hotkey,
        start: Instant,
    }

    impl Rig {
        fn new() -> Self {
            Self::with("ctrl_left+space")
        }

        fn with(shortcut: &str) -> Self {
            let blocking = Arc::new(Mutex::new(HashSet::new()));
            let hotkey: Hotkey = shortcut.parse().unwrap();
            let mut matcher = ShortcutMatcher::new(blocking);
            matcher.register("transcribe", hotkey).unwrap();
            Self {
                matcher,
                hotkey,
                start: Instant::now(),
            }
        }

        /// What happened: `Some(true)` pressed, `Some(false)` released.
        fn at(&mut self, ms: u64, event: KeyEvent) -> Option<bool> {
            let events = self
                .matcher
                .process(&event, self.start + Duration::from_millis(ms));
            assert!(events.len() <= 1);
            events.first().map(|e| e.is_pressed)
        }

        fn is_blocked(&self) -> bool {
            self.matcher.blocking.lock().unwrap().contains(&self.hotkey)
        }
    }

    #[test]
    fn modifier_first_fires() {
        let mut rig = Rig::new();
        assert_eq!(rig.at(0, event(CTRL, None, true)), None);
        assert_eq!(rig.at(900, event(CTRL, Some(Key::Space), true)), Some(true));
        assert!(rig.is_blocked());
        assert_eq!(
            rig.at(2000, event(CTRL, Some(Key::Space), false)),
            Some(false)
        );
    }

    #[test]
    fn key_first_fires_once_the_modifier_lands() {
        let mut rig = Rig::new();
        assert_eq!(
            rig.at(0, event(Modifiers::empty(), Some(Key::Space), true)),
            None
        );
        assert_eq!(rig.at(80, event(CTRL, None, true)), Some(true));
        // The app saw Space go down, so it must be allowed to see it come up.
        assert!(!rig.is_blocked());
        assert_eq!(
            rig.at(3000, event(CTRL, Some(Key::Space), false)),
            Some(false)
        );
        assert!(rig.is_blocked());
    }

    #[test]
    fn key_first_ends_when_the_modifier_is_let_go() {
        let mut rig = Rig::new();
        rig.at(0, event(Modifiers::empty(), Some(Key::Space), true));
        rig.at(80, event(CTRL, None, true));
        assert_eq!(
            rig.at(3000, event(Modifiers::empty(), None, false)),
            Some(false)
        );
        assert!(rig.is_blocked());
    }

    #[test]
    fn a_key_held_too_long_does_not_count() {
        let mut rig = Rig::new();
        let space = || event(Modifiers::empty(), Some(Key::Space), true);
        rig.at(0, space());
        // Its repeats don't restart the clock.
        rig.at(500, space());
        rig.at(530, space());
        assert_eq!(rig.at(560, event(CTRL, None, true)), None);
    }

    #[test]
    fn a_key_already_let_go_does_not_count() {
        let mut rig = Rig::new();
        rig.at(0, event(Modifiers::empty(), Some(Key::Space), true));
        rig.at(60, event(Modifiers::empty(), Some(Key::Space), false));
        assert_eq!(rig.at(90, event(CTRL, None, true)), None);
    }

    #[test]
    fn other_keys_and_modifiers_do_not_fire() {
        let mut rig = Rig::new();
        rig.at(0, event(Modifiers::empty(), Some(Key::Space), true));
        rig.at(20, event(Modifiers::empty(), Some(Key::V), true));
        assert_eq!(rig.at(40, event(CTRL, None, true)), None);

        let mut rig = Rig::new();
        rig.at(0, event(Modifiers::empty(), Some(Key::Space), true));
        assert_eq!(rig.at(40, event(Modifiers::SHIFT_LEFT, None, true)), None);
    }

    #[test]
    fn several_modifiers_may_land_after_the_key() {
        let mut rig = Rig::with("ctrl+alt+space");
        rig.at(0, event(Modifiers::empty(), Some(Key::Space), true));
        assert_eq!(rig.at(40, event(CTRL, None, true)), None);
        assert_eq!(
            rig.at(90, event(CTRL | Modifiers::OPT_LEFT, None, true)),
            Some(true)
        );
    }

    #[test]
    fn any_combination_fires_in_either_order() {
        for (shortcut, modifiers, key, opens_menu) in [
            ("ctrl+space", Modifiers::CTRL_RIGHT, Key::Space, false),
            ("ctrl+d", CTRL, Key::D, false),
            ("shift+f9", Modifiers::SHIFT_LEFT, Key::F9, false),
            ("alt+space", Modifiers::OPT_LEFT, Key::Space, true),
            ("super+j", Modifiers::CMD_LEFT, Key::J, true),
            (
                "ctrl+alt+shift+k",
                CTRL | Modifiers::OPT_LEFT | Modifiers::SHIFT_LEFT,
                Key::K,
                true,
            ),
        ] {
            let mut rig = Rig::with(shortcut);
            rig.at(0, event(modifiers, None, true));
            let pressed = rig.at(50, event(modifiers, Some(key), true));
            assert_eq!(pressed, Some(true), "{shortcut}, modifiers first");

            let mut rig = Rig::with(shortcut);
            rig.at(0, event(Modifiers::empty(), Some(key), true));
            let events = rig.matcher.process(
                &event(modifiers, None, true),
                rig.start + Duration::from_millis(80),
            );
            assert_eq!(events.len(), 1, "{shortcut}, key first");
            assert_eq!(events[0].opens_menu, opens_menu, "{shortcut}");
        }
    }

    #[test]
    fn repeats_do_not_fire_again() {
        let mut rig = Rig::new();
        rig.at(0, event(CTRL, None, true));
        rig.at(20, event(CTRL, Some(Key::Space), true));
        assert_eq!(rig.at(520, event(CTRL, Some(Key::Space), true)), None);
    }

    #[test]
    fn single_key_and_modifier_only_shortcuts_still_work() {
        let mut rig = Rig::with("escape");
        assert_eq!(
            rig.at(0, event(Modifiers::empty(), Some(Key::Escape), true)),
            Some(true)
        );

        let mut rig = Rig::with("ctrl+shift");
        rig.at(0, event(CTRL, None, true));
        assert_eq!(
            rig.at(30, event(CTRL | Modifiers::SHIFT_LEFT, None, true)),
            Some(true)
        );
    }

    #[test]
    fn unregistering_stops_hiding_the_combination() {
        let mut rig = Rig::new();
        assert!(rig.matcher.register("other", rig.hotkey).is_err());
        rig.matcher.unregister("transcribe");
        assert!(!rig.is_blocked());
    }
}
