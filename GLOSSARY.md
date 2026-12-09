# ToxicFrame

A desktop companion for Warframe: it tracks what the player owns and earns, watches the game for screens and trades, and helps buy and sell on warframe.market.

## Market

**Order**:
A player's standing offer on warframe.market to buy or sell an item at a price.
_Avoid_: listing, offer

**In-game order**:
An order whose player is in game right now, so a trade can actually happen. A player who is only online on the warframe.market website doesn't count.
_Avoid_: online order, active order

**Troll order**:
An in-game order priced far from the item's usual price (a sell order far below it, or a buy order far above it) that won't really trade.
_Avoid_: bait, fake order

**Undercut**:
Your sell order is undercut when another in-game, non-troll seller of the same item and rank asks less than you. Your undercut % doesn't change whether you are undercut, only the suggested price.

**Suggested price**:
The price proposed for your sell order: the lowest in-game, non-troll seller's price, lowered by your undercut %.
_Avoid_: target price

**Lowball buy order**:
A buy order well below what the item actually sold for this week; it almost never fills.

**Low end**:
What an item realistically sells for at the cheap end this week, taken from the day's lowest real sales.
_Avoid_: floor

**Flip**:
Buying an item with a buy order at a price that realistically fills and reselling it for a profit.

## Trades and items

**Trade**:
One completed in-game exchange of items and platinum with another player, recorded by auto-track or entered by hand.

**Auto-track**:
Recording a trade from EE.log without the player entering it, and closing the order it fulfilled.

**Trade log**:
The player's saved history of trades, tracked or entered by hand.
_Avoid_: trade history (that is the page that shows it)

**Ranked item**:
A mod or arcane, whose rank is part of its identity in trades and orders.

## Overlay

**Screen**:
A game screen the overlay recognises from its pixels, such as the relic reward screen or a riven cycle.

**Panel**:
One overlay window that shows over the game for a screen.

**Log hint**:
A line in EE.log saying a screen is about to appear; screen detection trusts its pixel read more when there is one.

## Alerts

**Reward alert**:
A notification that an alert, invasion or event currently offers a reward the player watches for (catalyst, reactor, exilus adapter, chosen parts).

**Seen list**:
The alerts the player has already been told about, kept so the same one isn't announced twice.
_Avoid_: fired list

## Data

**Data source**:
An outside origin of game or market data (browse.wf, DE world state, drop tables, the wiki, warframe.market), downloaded on a schedule and kept in one shared cache.
