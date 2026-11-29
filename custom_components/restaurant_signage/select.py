"""Presentation selection per group and per display."""

from __future__ import annotations

from homeassistant.components.select import SelectEntity

from .const import AUTO, BLANK, CAMERA_PREFIX
from .entity import SignageEntity, setup_dynamic

AUTO_LABEL = "Automatisch (Zeitplan)"
BLANK_LABEL = "Schwarz"


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    def factory(sig):
        wanted = {f"g_{g['id']}": (lambda gid=g["id"]: PresentationSelect(sig, "groups", gid))
                  for g in sig.data["groups"]}
        wanted.update({f"d_{d['id']}": (lambda did=d["id"]: PresentationSelect(sig, "displays", did))
                       for d in sig.data["displays"]})
        return wanted

    setup_dynamic(hass, entry, async_add_entities, factory)


class PresentationSelect(SignageEntity, SelectEntity):
    """Override the automatic presentation."""

    _attr_icon = "mdi:presentation-play"

    def __init__(self, sig, coll: str, obj_id: str) -> None:
        super().__init__(sig, coll, obj_id, "presentation")
        self._attr_name = "Präsentation"

    def _choices(self) -> dict[str, str]:
        """label -> value"""
        choices = {AUTO_LABEL: AUTO}
        for pres in self.sig.data["presentations"]:
            label = pres.get("name") or pres["id"]
            while label in choices:
                label += " "
            choices[label] = pres["id"]
        for cam in self.sig.data["settings"].get("cameras", []):
            choices[f"Kamera: {cam.get('name') or cam.get('entity_id')}"] = CAMERA_PREFIX + cam["entity_id"]
        choices[BLANK_LABEL] = BLANK
        return choices

    @property
    def options(self) -> list[str]:
        return list(self._choices())

    @property
    def current_option(self) -> str | None:
        value = (self.obj or {}).get("select_override") or AUTO
        for label, val in self._choices().items():
            if val == value:
                return label
        return AUTO_LABEL

    async def async_select_option(self, option: str) -> None:
        value = self._choices().get(option, AUTO)
        obj = self.obj
        if obj is not None:
            obj["select_override"] = value
            self.sig.store.save()
