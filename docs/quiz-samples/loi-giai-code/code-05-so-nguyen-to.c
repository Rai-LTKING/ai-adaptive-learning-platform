#include <stdio.h>

static int is_prime(long long x) {
    if (x < 2) return 0;
    if (x % 2 == 0) return x == 2;
    for (long long d = 3; d * d <= x; d += 2) {
        if (x % d == 0) return 0;
    }
    return 1;
}

int main(void) {
    int t;
    if (scanf("%d", &t) != 1) return 0;
    while (t--) {
        long long x;
        if (scanf("%lld", &x) != 1) break;
        puts(is_prime(x) ? "YES" : "NO");
    }
    return 0;
}
