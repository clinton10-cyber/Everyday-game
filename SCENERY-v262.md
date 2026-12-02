# Scenery (SW v262) - non-interactive, makes the world feel bigger

New js/core/scenery.js. terrainHeight(x,z) is now the single height function (drive.js getTerrainHeight uses it): flat inside the city, rolling hills from 740 m out (up to about 25 m near the far edge), flat again at the coast. Walker, cars and wrecks already sample terrain height, so they follow the hills.

Ground: the four flat grass strips are replaced by a coloured terrain mesh (grass, dry grass, dirt patches, rocky slopes).
Props (instanced, culled in 900 m chunks, counts scale with quality tier): broadleaf, pine and palm trees in forest patches, grass tufts, rocks and boulders, 8 fictional-brand billboards, farm paddocks with fences, open gates, huts, hay bales and cows, estate gates beside roads, an electricity pylon line with wires, wind turbines on the high ground.
Fences, huts, gates, billboards, pylons and turbines have colliders; trees, grass and rocks do not.
Structures from v261 avoid hills.
