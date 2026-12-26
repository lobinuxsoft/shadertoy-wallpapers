// The GLSL functions some nodes lean on, ported from Kóoch's WGSL ones (see ATTRIBUTION.md). Each
// goes into a shader only when a node asks for it. They compile as GLSL ES 3.00 (the preview) and
// as desktop GLSL 3.30 (the wallpaper).

interface Helper {
  /** Other helpers it calls, written before it. */
  needs?: string[];
  code: string;
}

/**
 * Octaves of a noise. `mode` 0 sums them (fBm), 1 folds each about its middle (turbulence), 2
 * turns the fold into sharp crests (ridged). `roughness` is how much each octave keeps of the one
 * before, `lacunarity` how much finer it is. Normalised back to 0..1.
 */
const fractal = (basis: string, deep: boolean) => {
  const [suffix, point] = deep ? ["3", "vec3"] : ["", "vec2"];
  // Simplex has no period: its lattice is skewed, so a wrapped cell repeats in skewed space.
  const next = basis === "simplex" ? "" : "\n        tile = graph_wrap_octave(tile, lacunarity);";
  return `float graph_${basis}_fractal${suffix}(${point} p, float octaves, float roughness, float lacunarity, int mode, vec2 period) {
    int count = int(clamp(floor(octaves + 0.5), 1.0, 8.0));
    float sum = 0.0;
    float weight = 0.0;
    float amplitude = 1.0;
    ${point} at = p;
    vec2 tile = period;
    for (int i = 0; i < count; i++) {
        float n = graph_${basis}_noise${suffix}(at, tile);
        float folded = abs(n * 2.0 - 1.0);
        float shaped = mode == 0 ? n : mode == 1 ? folded : (1.0 - folded) * (1.0 - folded);
        sum += amplitude * shaped;
        weight += amplitude;
        amplitude *= clamp(roughness, 0.0, 1.0);
        at *= lacunarity;${next}
    }
    return sum / max(weight, 0.00001);
}`;
};

/** The coordinate pushed around by the noise itself before it is read: smoke, marble, flame. */
const warp = (basis: string) => `vec2 graph_${basis}_warp(vec2 p, float amount, vec2 period) {
    vec2 push = vec2(graph_${basis}_noise(p + vec2(5.2, 1.3), period), graph_${basis}_noise(p + vec2(1.7, 9.2), period));
    return p + (push * 2.0 - 1.0) * amount;
}`;

export const HELPERS: Record<string, Helper> = {
  rotate: {
    code: `vec2 graph_rotate(vec2 uv, vec2 centre, float angle) {
    vec2 d = uv - centre;
    float s = sin(angle);
    float c = cos(angle);
    return centre + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
}`,
  },
  // normalize() of a zero vector is NaN, and an input left unwired gives one.
  normalize: {
    code: `vec3 graph_normalize(vec3 v) {
    float size = length(v);
    return size < 0.000001 ? vec3(0.0, 0.0, 1.0) : v / size;
}`,
  },
  overlay: {
    code: `vec4 graph_overlay(vec4 a, vec4 b) {
    vec4 low = 2.0 * a * b;
    vec4 high = 1.0 - 2.0 * (1.0 - a) * (1.0 - b);
    return mix(low, high, step(0.5, a));
}`,
  },
  cover: {
    code: `// The picture centred and as big as it takes to fill the screen, without stretching it.
vec2 graph_cover(vec2 uv, vec2 screen, vec2 picture) {
    vec2 size = max(picture, vec2(1.0));
    float zoom = max(screen.x / size.x, screen.y / size.y);
    return (uv - 0.5) * screen / (size * zoom) + 0.5;
}`,
  },
  wrap: {
    code: `// Wraps a lattice cell into \`period\`, so a noise hashed from it repeats every \`period\` cells with
// no seam. An axis at 0 is left open.
vec2 graph_wrap(vec2 cell, vec2 period) {
    vec2 wrapped = cell - period * floor(cell / max(period, vec2(1.0)));
    return mix(cell, wrapped, step(0.5, period));
}

// The period one octave finer, kept whole so it still wraps.
vec2 graph_wrap_octave(vec2 period, float lacunarity) {
    return floor(period * max(lacunarity, 1.0) + 0.5);
}`,
  },
  hash: {
    code: `// Pseudo-random numbers from a cell: PCG2D (Jarzynski & Olano 2020). Integers give the same on
// every graphics card, where sin() of a large number does not.
uvec2 graph_pcg2_mix(uvec2 v) {
    uint x = v.x + v.y * 1664525u;
    return uvec2(x, v.y + x * 1664525u);
}

uvec2 graph_pcg2(vec2 p) {
    uvec2 a = uvec2(ivec2(p)) * 1664525u + 1013904223u;
    uvec2 b = graph_pcg2_mix(a);
    uvec2 c = graph_pcg2_mix(b ^ (b >> 16u));
    return c ^ (c >> 16u);
}

// The top 24 bits, which a float holds exactly, as 0..1.
float graph_unit(uint h) {
    return float(h >> 8u) * 5.9604645e-8;
}

float graph_hash(vec2 p) {
    uvec2 h = graph_pcg2(p);
    return graph_unit(h.x ^ h.y);
}

vec2 graph_hash2(vec2 p) {
    uvec2 h = graph_pcg2(p);
    return vec2(graph_unit(h.x), graph_unit(h.y));
}

vec2 graph_gradient(vec2 cell) {
    return graph_hash2(cell) * 2.0 - 1.0;
}`,
  },
  hash3: {
    needs: ["wrap"],
    code: `// The same from a point in three dimensions, for noise that changes in place: PCG3D.
uvec3 graph_pcg3_mix(uvec3 v) {
    uint x = v.x + v.y * v.z;
    uint y = v.y + v.z * x;
    return uvec3(x, y, v.z + x * y);
}

uvec3 graph_pcg3(vec3 p) {
    uvec3 a = uvec3(ivec3(p)) * 1664525u + 1013904223u;
    uvec3 b = graph_pcg3_mix(a);
    return graph_pcg3_mix(b ^ (b >> 16u));
}

vec3 graph_unit3(uvec3 h) {
    return vec3(h >> 8u) * 5.9604645e-8;
}

float graph_hash3(vec3 p) {
    return graph_unit3(graph_pcg3(p)).x;
}

vec3 graph_gradient3(vec3 p) {
    return graph_unit3(graph_pcg3(p)) * 2.0 - 1.0;
}

// The third axis is the phase, which moves on rather than repeats.
vec3 graph_wrap3(vec3 cell, vec2 period) {
    return vec3(graph_wrap(cell.xy, period), cell.z);
}`,
  },
  value_noise: {
    needs: ["wrap", "hash"],
    code: `// A random value at each lattice point, smoothed between them. 0..1.
float graph_value_noise(vec2 uv, vec2 period) {
    vec2 cell = floor(uv);
    vec2 f = fract(uv);
    vec2 w = f * f * (3.0 - 2.0 * f);
    float a = graph_hash(graph_wrap(cell, period));
    float b = graph_hash(graph_wrap(cell + vec2(1.0, 0.0), period));
    float c = graph_hash(graph_wrap(cell + vec2(0.0, 1.0), period));
    float d = graph_hash(graph_wrap(cell + vec2(1.0, 1.0), period));
    return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}`,
  },
  value_noise3: {
    needs: ["hash3"],
    code: `float graph_value_noise3(vec3 p, vec2 period) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    vec3 w = f * f * (3.0 - 2.0 * f);
    float a = mix(graph_hash3(graph_wrap3(cell, period)), graph_hash3(graph_wrap3(cell + vec3(1.0, 0.0, 0.0), period)), w.x);
    float b = mix(graph_hash3(graph_wrap3(cell + vec3(0.0, 1.0, 0.0), period)), graph_hash3(graph_wrap3(cell + vec3(1.0, 1.0, 0.0), period)), w.x);
    float c = mix(graph_hash3(graph_wrap3(cell + vec3(0.0, 0.0, 1.0), period)), graph_hash3(graph_wrap3(cell + vec3(1.0, 0.0, 1.0), period)), w.x);
    float d = mix(graph_hash3(graph_wrap3(cell + vec3(0.0, 1.0, 1.0), period)), graph_hash3(graph_wrap3(cell + vec3(1.0, 1.0, 1.0), period)), w.x);
    return mix(mix(a, b, w.y), mix(c, d, w.y), w.z);
}`,
  },
  gradient_noise: {
    needs: ["wrap", "hash"],
    code: `// Gradient (Perlin) noise: a random slope at each lattice point, blended with a quintic fade. 0..1.
float graph_gradient_noise(vec2 uv, vec2 period) {
    vec2 cell = floor(uv);
    vec2 f = fract(uv);
    vec2 fade = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(graph_gradient(graph_wrap(cell, period)), f);
    float b = dot(graph_gradient(graph_wrap(cell + vec2(1.0, 0.0), period)), f - vec2(1.0, 0.0));
    float c = dot(graph_gradient(graph_wrap(cell + vec2(0.0, 1.0), period)), f - vec2(0.0, 1.0));
    float d = dot(graph_gradient(graph_wrap(cell + vec2(1.0, 1.0), period)), f - vec2(1.0, 1.0));
    return mix(mix(a, b, fade.x), mix(c, d, fade.x), fade.y) * 0.5 + 0.5;
}`,
  },
  gradient_noise3: {
    needs: ["hash3"],
    code: `float graph_gradient_noise3(vec3 p, vec2 period) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    vec3 fade = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(graph_gradient3(graph_wrap3(cell, period)), f);
    float b = dot(graph_gradient3(graph_wrap3(cell + vec3(1.0, 0.0, 0.0), period)), f - vec3(1.0, 0.0, 0.0));
    float c = dot(graph_gradient3(graph_wrap3(cell + vec3(0.0, 1.0, 0.0), period)), f - vec3(0.0, 1.0, 0.0));
    float d = dot(graph_gradient3(graph_wrap3(cell + vec3(1.0, 1.0, 0.0), period)), f - vec3(1.0, 1.0, 0.0));
    float e = dot(graph_gradient3(graph_wrap3(cell + vec3(0.0, 0.0, 1.0), period)), f - vec3(0.0, 0.0, 1.0));
    float g = dot(graph_gradient3(graph_wrap3(cell + vec3(1.0, 0.0, 1.0), period)), f - vec3(1.0, 0.0, 1.0));
    float h = dot(graph_gradient3(graph_wrap3(cell + vec3(0.0, 1.0, 1.0), period)), f - vec3(0.0, 1.0, 1.0));
    float k = dot(graph_gradient3(graph_wrap3(cell + vec3(1.0, 1.0, 1.0), period)), f - vec3(1.0, 1.0, 1.0));
    float near = mix(mix(a, b, fade.x), mix(c, d, fade.x), fade.y);
    float far = mix(mix(e, g, fade.x), mix(h, k, fade.x), fade.y);
    return mix(near, far, fade.z) * 0.5 + 0.5;
}`,
  },
  simplex_noise: {
    needs: ["hash"],
    code: `// Simplex noise, after Stefan Gustavson's construction: the plane cut into triangles rather than
// squares, so it has no streaks along the axes. \`period\` is only there to match the others. 0..1.
float graph_simplex_noise(vec2 uv, vec2 period) {
    // Into the triangle lattice and back: (sqrt(3) - 1) / 2 and (3 - sqrt(3)) / 6.
    const float skew = 0.36602540;
    const float unskew = 0.21132487;
    vec2 cell = floor(uv + (uv.x + uv.y) * skew);
    vec2 a = uv - cell + (cell.x + cell.y) * unskew;
    vec2 corner = a.x > a.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec2 b = a - corner + unskew;
    vec2 c = a - 1.0 + 2.0 * unskew;
    vec3 falloff = max(0.5 - vec3(dot(a, a), dot(b, b), dot(c, c)), 0.0);
    vec3 contribution = falloff * falloff * falloff * falloff * vec3(
        dot(a, graph_gradient(cell)),
        dot(b, graph_gradient(cell + corner)),
        dot(c, graph_gradient(cell + 1.0)));
    return dot(contribution, vec3(70.0)) * 0.5 + 0.5;
}`,
  },
  simplex_noise3: {
    needs: ["hash3"],
    code: `// Space cut into tetrahedra: four lattice points read instead of eight.
float graph_simplex_noise3(vec3 p, vec2 period) {
    const float skew = 1.0 / 3.0;
    const float unskew = 1.0 / 6.0;
    vec3 cell = floor(p + dot(p, vec3(skew)));
    vec3 x0 = p - cell + dot(cell, vec3(unskew));
    vec3 e = step(vec3(0.0), x0 - x0.yzx);
    vec3 i1 = e * (1.0 - e.zxy);
    vec3 i2 = 1.0 - e.zxy * (1.0 - e);
    vec3 x1 = x0 - i1 + unskew;
    vec3 x2 = x0 - i2 + 2.0 * unskew;
    vec3 x3 = x0 - 0.5;
    vec4 w = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    vec4 d = vec4(
        dot(x0, graph_gradient3(cell)),
        dot(x1, graph_gradient3(cell + i1)),
        dot(x2, graph_gradient3(cell + i2)),
        dot(x3, graph_gradient3(cell + 1.0)));
    vec4 w2 = w * w;
    return dot(w2 * w2 * d, vec4(52.0)) * 0.5 + 0.5;
}`,
  },
  ...Object.fromEntries(
    ["value", "gradient", "simplex"].flatMap((basis): [string, Helper][] => {
      const wraps = basis === "simplex" ? [] : ["wrap"];
      return [
        [`${basis}_fractal`, { needs: [...wraps, `${basis}_noise`], code: fractal(basis, false) }],
        [`${basis}_fractal3`, { needs: [...wraps, `${basis}_noise3`], code: fractal(basis, true) }],
        [`${basis}_warp`, { needs: [`${basis}_noise`], code: warp(basis) }],
      ];
    }),
  ),
  voronoi: {
    needs: ["wrap", "hash"],
    code: `// Cellular (Voronoi) noise: one point per cell, \`randomness\` of the way from the cell's middle to a
// random place, circling with \`phase\` so the cells can move.
struct GraphVoronoi {
    float f1; // distance to the nearest point
    float f2; // to the second nearest
    float edge; // to the nearest border between cells
    float cell; // a random value per cell
    vec2 position; // where the nearest point is
};

// 0 round cells, 1 diamonds, 2 squares.
float graph_voronoi_distance(vec2 d, int metric) {
    vec2 a = abs(d);
    return metric == 1 ? a.x + a.y : metric == 2 ? max(a.x, a.y) : length(d);
}

vec2 graph_voronoi_point(vec2 cell, float randomness, float phase, vec2 period) {
    return mix(vec2(0.5), 0.5 + 0.5 * sin(phase + 6.2831855 * graph_hash2(graph_wrap(cell, period))), randomness);
}

// Smooth minimum over \`distances\` except \`skipped\`, around their true minimum \`least\`.
float graph_voronoi_blend(float distances[25], int skipped, float least, float k) {
    float sum = 0.0;
    for (int i = 0; i < 25; i++) {
        if (i != skipped) sum += exp(-(distances[i] - least) / k);
    }
    return least - k * log(max(sum, 1e-6));
}

GraphVoronoi graph_voronoi(vec2 uv, float randomness, float phase, float smoothness, int metric, bool edges, vec2 period) {
    vec2 cell = floor(uv);
    vec2 f = fract(uv);
    GraphVoronoi found = GraphVoronoi(8.0, 8.0, 0.0, 0.0, vec2(0.0));
    float distances[25];
    int nearest_index = 0;
    vec2 nearest = vec2(0.0);
    vec2 nearest_cell = vec2(0.0);
    // 5x5, not 3x3: the second nearest point can be two cells away.
    for (int y = -2; y <= 2; y++) {
        for (int x = -2; x <= 2; x++) {
            vec2 offset = vec2(float(x), float(y));
            vec2 point = graph_voronoi_point(cell + offset, randomness, phase, period);
            vec2 r = offset + point - f;
            float d = graph_voronoi_distance(r, metric);
            int index = (y + 2) * 5 + x + 2;
            distances[index] = d;
            if (d < found.f1) {
                found.f2 = found.f1;
                found.f1 = d;
                found.cell = graph_hash(graph_wrap(cell + offset, period));
                found.position = cell + offset + point;
                nearest = r;
                nearest_cell = offset;
                nearest_index = index;
            } else if (d < found.f2) {
                found.f2 = d;
            }
        }
    }
    // The true distance to a border takes a second look around the nearest cell, only when used.
    if (edges) {
        float edge = 8.0;
        for (int y = -2; y <= 2; y++) {
            for (int x = -2; x <= 2; x++) {
                vec2 offset = nearest_cell + vec2(float(x), float(y));
                vec2 r = offset + graph_voronoi_point(cell + offset, randomness, phase, period) - f;
                vec2 apart = r - nearest;
                if (dot(apart, apart) > 0.00001) edge = min(edge, dot(0.5 * (nearest + r), normalize(apart)));
            }
        }
        found.edge = edge;
    }
    float blend = clamp(smoothness, 0.0, 1.0);
    if (blend > 0.0) {
        // Past 0.12 the 5x5 search is too narrow and the blend tears.
        float k = blend * 0.12;
        float f1 = graph_voronoi_blend(distances, -1, found.f1, k);
        float f2 = graph_voronoi_blend(distances, nearest_index, found.f2, k);
        found.edge = mix(found.edge, 0.5 * (f2 - f1), blend);
        found.f1 = f1;
        found.f2 = f2;
    }
    return found;
}`,
  },
  box: {
    code: `float graph_box(vec2 uv, vec2 size, float softness) {
    vec2 d = abs(uv - 0.5) - size * 0.5;
    float s = max(softness, 0.00001);
    vec2 m = 1.0 - smoothstep(vec2(-s), vec2(s), d);
    return m.x * m.y;
}`,
  },
  ring: {
    code: `float graph_ring(vec2 uv, float radius, float thickness, float softness) {
    float d = abs(length(uv - 0.5) - radius) - thickness * 0.5;
    float s = max(softness, 0.00001);
    return 1.0 - smoothstep(-s, s, d);
}`,
  },
  polygon: {
    code: `float graph_polygon(vec2 uv, float sides, float radius, float softness) {
    vec2 p = uv - 0.5;
    float n = max(floor(sides + 0.5), 3.0);
    float segment = 6.2831855 / n;
    float a = atan(p.x, p.y + 0.000000001);
    float d = length(p) * cos(a - segment * floor(a / segment + 0.5)) / cos(segment * 0.5);
    float s = max(softness, 0.00001);
    return 1.0 - smoothstep(radius - s, radius + s, d);
}`,
  },
  checker: {
    code: `float graph_checker(vec2 uv, vec2 tiles) {
    vec2 cell = floor(uv * tiles);
    return fract((cell.x + cell.y) * 0.5) * 2.0;
}`,
  },
};

/** The helpers asked for and the ones those call, each once and after what it needs. */
export function helperCode(wanted: Iterable<string>): string {
  const done = new Set<string>();
  const out: string[] = [];
  const add = (name: string) => {
    if (done.has(name)) return;
    done.add(name);
    const helper = HELPERS[name];
    helper.needs?.forEach(add);
    out.push(helper.code);
  };
  for (const name of wanted) add(name);
  return out.join("\n\n");
}
