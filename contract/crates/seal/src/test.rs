extern crate std;

use super::*;

const MAX: u32 = 200;

fn seed(env: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(env, &[n; 32])
}

fn both() -> [Bound; 2] {
    [Bound::AtMost, Bound::AtLeast]
}

fn inside(bound: Bound, limit: u32, value: u32) -> bool {
    match bound {
        Bound::AtMost => value <= limit,
        Bound::AtLeast => value >= limit,
    }
}

#[test]
fn a_slip_exists_exactly_when_the_value_is_inside_the_limit() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let s = seed(&env, 7);
    for bound in both() {
        for limit in [0, 1, 99, 199, MAX] {
            let sealed = seal(&env, bound, limit, MAX, &s).unwrap();
            for value in [0, 1, 50, 98, 99, 100, 199, MAX] {
                match slip(&env, bound, limit, value, MAX, &s) {
                    Some(w) => {
                        assert!(inside(bound, limit, value));
                        assert!(holds(&env, bound, value, MAX, &w, &sealed));
                    }
                    None => assert!(!inside(bound, limit, value)),
                }
            }
        }
    }
}

#[test]
fn a_slip_cannot_be_stretched_past_its_value() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let s = seed(&env, 9);
    for bound in both() {
        let (limit, value, past) = match bound {
            Bound::AtMost => (120, 100, 101),
            Bound::AtLeast => (80, 100, 99),
        };
        let sealed = seal(&env, bound, limit, MAX, &s).unwrap();
        let w = slip(&env, bound, limit, value, MAX, &s).unwrap();
        assert!(holds(&env, bound, value, MAX, &w, &sealed));
        assert!(!holds(&env, bound, past, MAX, &w, &sealed));
    }
}

#[test]
fn an_agent_can_weaken_a_slip_by_hashing_it_forward() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let s = seed(&env, 3);
    let sealed = seal(&env, Bound::AtMost, 150, MAX, &s).unwrap();
    let at_140 = slip(&env, Bound::AtMost, 150, 140, MAX, &s).unwrap();
    let at_90 = walk(&env, &at_140, 50);
    assert_eq!(at_90, slip(&env, Bound::AtMost, 150, 90, MAX, &s).unwrap());
    assert!(holds(&env, Bound::AtMost, 90, MAX, &at_90, &sealed));
}

#[test]
fn values_past_the_range_never_hold() {
    let env = Env::default();
    let s = seed(&env, 1);
    for bound in both() {
        assert_eq!(bound.steps(MAX + 1, MAX), None);
        assert!(!holds(&env, bound, MAX + 1, MAX, &s, &s));
        assert!(seal(&env, bound, MAX + 1, MAX, &s).is_none());
    }
}

#[test]
fn a_slip_from_another_seed_does_not_hold() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let sealed = seal(&env, Bound::AtMost, 100, MAX, &seed(&env, 1)).unwrap();
    let w = slip(&env, Bound::AtMost, 100, 60, MAX, &seed(&env, 2)).unwrap();
    assert!(!holds(&env, Bound::AtMost, 60, MAX, &w, &sealed));
}

/// `vectors/seal.json` is shared with the TypeScript SDK. Both sides must agree.
#[test]
fn matches_the_shared_vectors() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let text = include_str!("../../../vectors/seal.json");
    let mut seen = 0;
    for line in text.lines().filter(|l| l.contains("\"seed\"")) {
        let field = |name: &str| -> std::string::String {
            let at = line.find(&std::format!("\"{name}\"")).unwrap() + name.len() + 3;
            let rest = line[at..].trim_start().trim_start_matches('"');
            let end = rest.find(['"', ',', '}']).unwrap();
            std::string::String::from(rest[..end].trim())
        };
        let num = |name: &str| field(name).parse::<u32>().unwrap();
        let hex = |name: &str| {
            let h = field(name);
            let mut out = [0u8; 32];
            for (i, b) in out.iter_mut().enumerate() {
                *b = u8::from_str_radix(&h[2 * i..2 * i + 2], 16).unwrap();
            }
            BytesN::from_array(&env, &out)
        };
        let bound = match field("bound").as_str() {
            "at_most" => Bound::AtMost,
            "at_least" => Bound::AtLeast,
            other => panic!("unknown bound {other}"),
        };
        let (limit, value, max) = (num("limit"), num("value"), num("max"));
        let (s, sl, se) = (hex("seed"), hex("slip"), hex("seal"));
        assert_eq!(seal(&env, bound, limit, max, &s).unwrap(), se);
        assert_eq!(slip(&env, bound, limit, value, max, &s).unwrap(), sl);
        assert!(holds(&env, bound, value, max, &sl, &se));
        seen += 1;
    }
    assert_eq!(seen, 8);
}
