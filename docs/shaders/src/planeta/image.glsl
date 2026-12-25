// Planeta con anillos: una esfera y un disco, resueltos sin marchar rayos.

float hash(vec2 p) { return fract(sin(dot(p, vec2(63.7, 157.3))) * 43758.5453); }

float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p)
{
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.1 + 19.0; a *= 0.5; }
    return v;
}

const vec3 LIGHT = normalize(vec3(-0.62, 0.42, 0.66));
const vec3 AXIS = normalize(vec3(0.30, 0.90, 0.30));

// Primer corte de un rayo con la esfera unidad, o -1.
float sphere(vec3 ro, vec3 rd)
{
    float b = dot(ro, rd), h = b * b - dot(ro, ro) + 1.0;
    return h < 0.0 ? -1.0 : -b - sqrt(h);
}

// Color y opacidad del anillo a distancia r del centro.
vec4 ring(float r)
{
    float inside = smoothstep(1.36, 1.42, r) * smoothstep(2.36, 2.28, r);
    float bands = 0.42 + 0.58 * noise(vec2(r * 21.0, 2.0)) * (0.55 + 0.75 * noise(vec2(r * 74.0, 8.0)));
    bands *= 1.0 - 0.92 * smoothstep(0.045, 0.02, abs(r - 1.93));
    vec3 tint = mix(vec3(1.00, 0.74, 0.50), vec3(0.62, 0.55, 0.86), smoothstep(1.4, 2.3, r));
    return vec4(tint, clamp(inside * bands * 1.25, 0.0, 1.0));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 p = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
    float a = 0.10 * sin(iTime * 0.07);
    vec3 ro = vec3(4.6 * sin(a), 0.35, 4.6 * cos(a));
    vec3 f = normalize(vec3(-0.55, 0.0, 0.0) - ro), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
    vec3 rd = normalize(p.x * r + p.y * u + 1.45 * f);

    // Espacio: nebulosa y estrellas en dos tamaños.
    float neb = fbm(p * 2.2 + 4.0 + iTime * 0.004), neb2 = fbm(p * 3.1 - 8.0);
    vec3 col = vec3(0.012, 0.012, 0.035);
    col += vec3(0.34, 0.10, 0.34) * pow(neb, 2.6) * 0.75 + vec3(0.04, 0.26, 0.38) * pow(neb2, 3.0) * 0.80;
    for (int i = 0; i < 2; i++) {
        float size = 38.0 + 44.0 * float(i);
        vec2 g = (p + iTime * 0.0009 * (2.0 - float(i))) * size, id = floor(g);
        float h = hash(id + float(i) * 31.0);
        vec2 q = fract(g) - 0.5 - 0.5 * (vec2(hash(id + 5.0), hash(id + 9.0)) - 0.5);
        col += mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.86, 1.0), fract(h * 91.0))
             * step(0.915, h) * smoothstep(0.10, 0.0, length(q)) * (0.6 + 0.4 * sin(iTime + h * 60.0));
    }

    float ts = sphere(ro, rd);
    float tr = -dot(ro, AXIS) / dot(rd, AXIS);
    vec3 hitRing = ro + rd * tr;
    vec4 rg = tr > 0.0 ? ring(length(hitRing)) : vec4(0.0);
    // El planeta le hace sombra al anillo.
    rg.rgb *= (0.55 + 0.75 * max(dot(-rd, LIGHT) * 0.5 + 0.5, 0.0));
    float shade = smoothstep(1.05, 0.93, length(cross(hitRing, LIGHT))) * step(dot(hitRing, LIGHT), 0.0);
    rg.rgb *= 1.0 - 0.94 * shade;

    // Atmósfera por fuera del borde.
    vec3 closest = ro - rd * dot(ro, rd);
    float rim = length(closest);
    float day = clamp(dot(normalize(closest), LIGHT) * 0.6 + 0.45, 0.0, 1.0);
    if (ts < 0.0) col += vec3(1.0, 0.46, 0.34) * exp(-(rim - 1.0) * 13.0) * day * 0.60;

    if (rg.a > 0.0 && (ts < 0.0 || tr > ts)) col = mix(col, rg.rgb, rg.a);

    if (ts > 0.0) {
        vec3 n = ro + rd * ts;
        // Latitud y longitud respecto del eje, con el planeta girando.
        vec3 e1 = normalize(cross(AXIS, vec3(0, 0, 1))), e2 = cross(AXIS, e1);
        float lat = dot(n, AXIS), lon = atan(dot(n, e2), dot(n, e1)) + iTime * 0.045;
        vec2 m = vec2(cos(lon), sin(lon)) * sqrt(max(1.0 - lat * lat, 0.0));
        float swirl = fbm(vec2(m.x * 2.4 + 7.0, lat * 6.0 + m.y * 2.4));
        float band = 0.5 + 0.5 * sin(lat * 15.0 + swirl * 4.6);
        float fine = fbm(vec2(m.x * 5.0 + swirl * 2.0, lat * 26.0 + m.y * 5.0));
        vec3 surf = mix(vec3(0.66, 0.20, 0.32), vec3(1.00, 0.66, 0.40), band);
        surf = mix(surf, vec3(1.00, 0.88, 0.70), smoothstep(0.50, 0.80, fine) * 0.65);
        surf = mix(surf, vec3(0.30, 0.13, 0.36), smoothstep(0.55, 1.0, abs(lat)) * 0.75);

        float dif = smoothstep(-0.14, 0.95, dot(n, LIGHT));
        // Y el anillo le hace sombra al planeta.
        float k = -dot(n, AXIS) / dot(LIGHT, AXIS);
        if (k > 0.0) dif *= 1.0 - 0.78 * ring(length(n + LIGHT * k)).a;
        vec3 body = surf * (0.018 + 1.25 * dif);
        float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
        body += vec3(1.0, 0.50, 0.38) * fres * (0.10 + 1.1 * dif);
        col = mix(col, body, smoothstep(1.0, 0.994, rim));
        if (tr > 0.0 && tr < ts) col = mix(col, rg.rgb, rg.a);
    }

    col = 1.0 - exp(-col * 1.45);
    col += (hash(fragCoord + fract(iTime)) - 0.5) / 170.0;
    fragColor = vec4(col, 1.0);
}
