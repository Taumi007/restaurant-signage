"""Power switches per TV group."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity

from .entity import SignageEntity, setup_dynamic


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    setup_dynamic(hass, entry, async_add_entities, lambda sig: {
        f"g_{g['id']}": (lambda gid=g["id"]: GroupPowerSwitch(sig, gid)) for g in sig.data["groups"]
    })


class GroupPowerSwitch(SignageEntity, SwitchEntity):
    """Turns all TVs of a group on/off."""

    _attr_icon = "mdi:television"

    def __init__(self, sig, group_id: str) -> None:
        super().__init__(sig, "groups", group_id, "power")
        self._attr_name = "Fernseher"

    @property
    def is_on(self) -> bool:
        return self.sig.group_power(self.obj_id)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        obj = self.obj or {}
        return {"power_mode": obj.get("power_mode"),
                "displays": [d["name"] for d in self.sig.data["displays"] if d.get("group_id") == self.obj_id]}

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.sig.async_set_group_power(self.obj_id, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.sig.async_set_group_power(self.obj_id, False)
