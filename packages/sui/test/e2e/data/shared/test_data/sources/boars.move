// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

module test_data::boars;

use std::string::{utf8, String};
use sui::package;
use sui::transfer_policy;
use sui::url::{Self, Url};

/// For when a witness type passed is not an OTW.
const ENotOneTimeWitness: u64 = 0;

/// An OTW to use when creating a Publisher
public struct BOARS has drop {}

public struct Boar has key, store {
    id: UID,
    img_url: String,
    name: String,
    description: String,
    creator: Option<String>,
    price: Option<String>,
    metadata: Metadata,
    buyer: address,
    full_url: Url,
}

public struct Metadata has store {
    age: u64,
}

/// Shared Publisher object created during init
public struct SharedPublisher has key {
    id: UID,
    publisher: package::Publisher,
}

fun init(otw: BOARS, ctx: &mut TxContext) {
    assert!(sui::types::is_one_time_witness(&otw), ENotOneTimeWitness);

    let pub = package::claim(otw, ctx);

    // Display V1 can no longer be created, so no Display is set up here. Creating a
    // TransferPolicy instead keeps one framework-typed event
    // (`0x2::transfer_policy::TransferPolicyCreated<Boar>`) emitted by this initializer,
    // where `display::update_version` used to emit one. The event query tests rely on it.
    let (policy, cap) = transfer_policy::new<Boar>(&pub, ctx);
    transfer::public_share_object(policy);
    transfer::public_transfer(cap, ctx.sender());

    // Share the Publisher so tests can use it
    transfer::share_object(SharedPublisher {
        id: object::new(ctx),
        publisher: pub,
    });
}

/// Create a new Boar object - public function for tests to create their own Boars
public fun create_boar(recipient: address, ctx: &mut TxContext) {
    let boar = Boar {
        id: object::new(ctx),
        img_url: utf8(b"first.png"),
        name: utf8(b"First Boar"),
        description: utf8(b"First Boar from the Boars collection!"),
        creator: option::some(utf8(b"Chris")),
        price: option::none(),
        metadata: Metadata {
            age: 10,
        },
        buyer: recipient,
        full_url: url::new_unsafe_from_bytes(
            b"https://get-a-boar.fullurl.com/",
        ),
    };
    transfer::transfer(boar, recipient)
}
