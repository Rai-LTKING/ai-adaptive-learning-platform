use std::io::{self, Read};

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let n: u64 = input.trim().parse().unwrap();

    const MOD: u64 = 1_000_000_007;
    let (mut a, mut b) = (0u64, 1u64);
    for _ in 0..n {
        let next = (a + b) % MOD;
        a = b;
        b = next;
    }
    println!("{}", a);
}
