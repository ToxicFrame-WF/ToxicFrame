local modData = {
	-- a comment { with brace
	--[[ block
	   comment ]]
	Mods = {
		["Abating Link"] = {
			BaseDrain = 6,
			Description = "Link Augment: Reduces Armor Rating by 60% on enemies targeted by Link.",
			Image = "AbatingLinkMod.png",
			InternalName = "/Lotus/Powersuits/Trinity/LinkAugmentCard",
			Introduced = "15.6",
			CodexSecret = false,
			IsAbilityAugment = true,
			Link = "Abating Link",
			MaxRank = 3,
			Name = "Abating Link",
			Icon = "AbatingLink.png",
			Polarity = "Zenurik",
			Rarity = "Rare",
			Tradable = true,
			Transmutable = false,
			Type = "Trinity" 
		},
		["Amar's Anguish"] = {
			Description = "Quote \"x\"\n" .. helper(),
			Image = "Amar'sAnguishMod.png",
			InternalName = "/Lotus/StoreItems/Upgrades/Mods/Amars",
			Link = "Amar's Anguish",
			Weird = broken(1, { 2 }),
			Rarity = 'Rare'
		},
		["Bad Entry"] = { InternalName = "/Lotus/NoLink" },
	}
}
