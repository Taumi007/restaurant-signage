"""Quick action buttons."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity

from .entity import SignageEntity


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    sig = entry.runtime_data
    async_add_entities([
        ActionButton(sig, "reload", "Player neu laden", "mdi:reload", lambda: sig.reload_players()),
        ActionButton(sig, "all_on", "Alle Fernseher ein", "mdi:television", lambda: sig.async_set_all_power(True)),
        ActionButton(sig, "all_off", "Alle Fernseher aus", "mdi:television-off",
                     lambda: sig.async_set_all_power(False)),
        ActionButton(sig, "apply_schedule", "Zeitplan anwenden", "mdi:calendar-clock",
                     lambda: sig.async_apply_schedule()),
        ActionButton(sig, "clear_message", "Laufschrift entfernen", "mdi:message-off",
                     lambda: sig.show_message("")),
        ActionButton(sig, "all_auto", "Alle auf Automatik", "mdi:autorenew", lambda: _all_auto(sig)),
    ])


def _all_auto(sig) -> None:
    for coll in ("groups", "displays"):
        for obj in sig.data[coll]:
            obj["select_override"] = "auto"
    sig.store.save()


class ActionButton(SignageEntity, ButtonEntity):
    """Runs an action."""

    def __init__(self, sig, key, name, icon, action) -> None:
        super().__init__(sig, None, None, key)
        self._attr_name = name
        self._attr_icon = icon
        self._action = action

    async def async_press(self) -> None:
        result = self._action()
        if hasattr(result, "__await__"):
            await result
