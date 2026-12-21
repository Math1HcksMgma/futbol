// Motor C++17 de cinemática esquelética (15 huesos + balón Mundial 2026)
// Compilar: g++ -std=c++17 motion.cpp -o motion && ./motion > poses.txt
// Genera 29 clips x 61 fotogramas:
// 0 Reposo, 1 Correr, 2 Saltar, 3 Pasar, 4 Celebrar, 5 Tirar al arco,
// 6 Barrida, 7 Atajada, 8 Saque lateral, y 9..28 los 20 Regates distintos.
#include <iostream>
#include <iomanip>
#include <cmath>
#include <algorithm>
using namespace std;

const double pi = acos(-1.0);
double bump(double t, double a, double b) {
  return pow(sin(pi * clamp((t - a) / (b - a), 0.0, 1.0)), 2.0);
}

int main() {
  cout << fixed << setprecision(2);
  for (int i = 0; i < 29; i++) {
    for (int frame = 0; frame <= 60; frame++) {
      double t = frame / 60.0, p = 2.0 * pi * t, c = cos(p), s = sin(p);
      double x = 0, y = 94, z = 0, lean = 5, twist = 0, roll = 0, turn = 0;
      double bx = 14, by = 11, bz = 42, spin = 0;
      double thigh[2] = {}, knee[2] = {}, side[2] = {}, arm[2] = {};
      double spread[2] = {}, elbow[2] = {}, foot[2] = {}, toe[2] = {};

      for (int j = 0; j < 2; j++) {
        double h = j ? 1.0 : -1.0, v = c * h, w = s * h;
        thigh[j] = -6; knee[j] = 11; arm[j] = 8; spread[j] = 14; elbow[j] = -24;

        if (i == 0) {
          // 0: Reposo atlético en cancha
          y = 93.2 + 1.1 * c;
          lean = 7 + 1.5 * s;
          twist = 4 * s;
          roll = 1.8 * c;
          thigh[j] = -9 - 3 * v;
          knee[j] = 17 + 4 * v;
          side[j] = 4;
          arm[j] = 9 + 7 * v;
          spread[j] = 16 + 2 * c;
          elbow[j] = -36 - 4 * c;
          bx = 12 + 2 * s; bz = 38;
        } else if (i == 1) {
          // 1: Correr / Sprint
          y = 92 - 2.4 * cos(2 * p);
          lean = 15;
          twist = -18 * c;
          roll = 4.2 * s;
          thigh[j] = -14 - 36 * v;
          knee[j] = 40 - 18 * v - 24 * w + 12 * max(0.0, -w);
          foot[j] = 22 - 10 * v + 12 * max(0.0, v);
          arm[j] = 6 + 56 * v;
          elbow[j] = -78 + 13 * v;
          spread[j] = 17 + 6 * v;
          bx = 24 + 5 * s; bz = 66 + 13 * sin(2 * p); spin = 720 * t;
        } else if (i == 2 || i == 4) {
          // 2: Saltar / Cabezazo | 4: Celebrar gol
          double jump = bump(t, .18, .80);
          double bend = bump(t, .02, .34) + bump(t, .64, .96);
          double cheer = (i == 4) ? bump(t, 0, 1) : 0;
          y += jump * (i == 2 ? 44 : 20) - 15 * bend;
          lean += 18 * bend - (i == 2 ? 16 * bump(t, .42, .72) : 15 * cheer);
          thigh[j] -= 32 * bend + jump * (18 + h * 16);
          knee[j] += 56 * bend + 40 * jump;
          arm[j] += 38 * bend - 132 * jump * (i == 2);
          spread[j] += cheer * 142 + 22 * jump;
          elbow[j] -= cheer * 24;
          twist = cheer * 22 * sin(3 * p);
          by = (i == 2) ? 11 + 170 * bump(t, .1, .9) : 11;
          bz = (i == 2) ? 46 - 26 * s : 42;
        } else if (i == 3 || i == 5) {
          // 3: Pasar la pelota | 5: Tirar al arco
          double wind = bump(t, .03, .48), hit = bump(t, .35, .90), send = bump(t, .42, 1.0);
          double power = (i == 5) ? 1.0 : 0.58;
          x = -10 * (wind + hit);
          roll = 13 * hit;
          twist = power * 38 * (wind - hit);
          lean += 10 * wind + 7 * hit;
          bx = 13 + send * (i == 3 ? 62 : 22);
          by += power * send * 65 * (i == 5);
          bz += send * 225;
          spin = send * 900;
          if (j) {
            thigh[j] += power * (36 * wind - 78 * hit);
            knee[j] += power * (74 * wind + 11 * hit);
            toe[j] = (i == 3) ? 55 * hit : 0;
            foot[j] = 25 * wind;
          }
          arm[j] += h * 44 * (wind - hit);
          spread[j] += power * 45 * (wind + hit);
        } else if (i == 6) {
          // 6: Barrida defensiva al ras del césped
          double sl = bump(t, .10, .88);
          y = 94 - 56 * sl;
          z = 38 * sl;
          lean = -46 * sl;
          roll = -22 * sl;
          twist = 24 * sl;
          thigh[j] = j ? (-58 * sl) : (-18 * sl);
          knee[j] = j ? (12 * sl) : (88 * sl);
          foot[j] = j ? (32 * sl) : 0;
          arm[j] = 32 * sl;
          spread[j] = 52 * sl;
          elbow[j] = -35;
          bz = 42 + 70 * sl;
        } else if (i == 7) {
          // 7: Atajada / Vuelo de arquero
          double dv = bump(t, .08, .90);
          x = 58 * dv;
          y = 94 + 18 * bump(t, .12, .56) - 42 * bump(t, .45, .95);
          roll = -68 * dv;
          lean = 14 * dv;
          thigh[j] = -24 * dv - h * 14 * dv;
          knee[j] = 34 * dv;
          arm[j] = -148 * dv;
          spread[j] = 32 + 24 * dv;
          elbow[j] = -12 * dv;
          bx = 64 * dv; by = 11 + 88 * bump(t, .10, .72); bz = 36;
        } else if (i == 8) {
          // 8: Saque lateral con ambas manos sobre la cabeza
          double arch = bump(t, .05, .52), rel = bump(t, .42, .95);
          lean = -24 * arch + 22 * rel;
          y = 94 - 4 * rel;
          thigh[j] = -10 + h * 14 * (arch + rel);
          knee[j] = 18 + 10 * rel;
          arm[j] = -165 * arch - 95 * rel;
          spread[j] = 8;
          elbow[j] = -72 * arch - 18 * rel;
          bx = 0;
          by = 182 - 50 * bump(t, .62, 1.0);
          bz = -8 * arch + 150 * bump(t, .52, 1.0);
        } else {
          // 9..28: Los 20 Regates distintos
          int d = i - 9;
          int sign = (d % 2) ? -1 : 1;
          double a = bump(t, 0, 1), q = sin(2 * p), u = sin(3 * p), m = sign * h;
          double dx = 0, forward = 0, lift = 0, step = 0;
          switch (d) {
            case 0: lift = 185 * bump(t, .16, .88); forward = 38 * s; dx = 22 * a; step = 55 * bump(t, 0, .42); break;
            case 1: lift = 162 * bump(t, .27, .96); forward = -24 * s; dx = -32 * s; step = 62 * bump(t, .1, .55); break;
            case 2: dx = 22 * s; forward = 7 * q; step = 13 * abs(s); break;
            case 3: dx = 9 * q; forward = 17 * q; step = 17 * abs(q); break;
            case 4: dx = 38 * a - 13 * s; forward = 16 * s; step = 28 * a; break;
            case 5: dx = 31 * s - 15 * a; forward = 22 * a; step = 25 * abs(s); toe[j] = 33 * s; break;
            case 6: dx = 8 * s; forward = 6 * q; side[j] = (m == 1) ? 30 * s : 0; step = 38 * a; break;
            case 7: dx = 18 * s; forward = 4 * q; side[j] = m * 34 * q; step = 40 * abs(s); break;
            case 8: dx = 28 * q; forward = 14 * s; step = 25 * abs(q); break;
            case 9: dx = 37 * a; forward = 16 * q; step = 24 * abs(s); turn = -65 * a; break;
            case 10: turn = sign * 360 * t; dx = 36 * s; forward = 35 * (c - 1); step = 25 * a; break;
            case 11: turn = 175 * a; dx = 28 * s; forward = -46 * a; step = 30 * abs(s); break;
            case 12: dx = 32 * a; forward = -22 * a; step = 27 * a; toe[j] = m * 40 * a; break;
            case 13: dx = 45 * a; forward = -15 * s; step = 20 * a; side[j] = 15 * m * s; break;
            case 14: dx = 18 * s; forward = 25 * a; lift = 60 * abs(q); step = 33 * abs(q); break;
            case 15: dx = 9 * q; forward = 19 * s; lift = 130 * a; step = 56 * abs(s); break;
            case 16: dx = 36 * s; forward = 19 * q; step = 23 * abs(s); break;
            case 17: dx = -24 * q; forward = 32 * s; step = 30 * a; turn = 40 * s; break;
            case 18: dx = 26 * u; forward = 12 * q; step = 22 * abs(u); break;
            default: dx = -14 * a; forward = -80 * a; step = 25 * abs(s); side[j] = 22 * a; break;
          }
          bx = sign * (9 + dx); bz = 37 + forward; by += lift; spin = forward * 5;
          double f = max(0.0, m * s);
          x = sign * (dx * .38 - 8 * s); y -= 4 * a; lean += 10 * a;
          roll = sign * 14 * s; twist = sign * 25 * q;
          thigh[j] -= 12 * a + step * (m > 0 ? 1.0 : .3) + 18 * f;
          knee[j] += 21 * a + 18 * f;
          side[j] += m * dx * .42;
          arm[j] += m * 30 * s;
          spread[j] += 24 * a;
          elbow[j] -= 24 * f;
        }
      }

      cout << x << ' ' << y << ' ' << z << ' ' << turn << ' ' << lean << ' ' << twist << ' ' << roll
           << ' ' << bx << ' ' << by << ' ' << bz << ' ' << spin;
      for (int j = 0; j < 2; j++) {
        cout << ' ' << thigh[j] << ' ' << knee[j] << ' ' << side[j] << ' ' << arm[j]
             << ' ' << spread[j] << ' ' << elbow[j] << ' ' << foot[j] << ' ' << toe[j];
      }
      cout << '\n';
    }
  }
  return 0;
}
