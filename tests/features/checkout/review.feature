Feature: Checkout and place order: review page
  The checkout page shows the cart, a notice for made-up data and the
  delivery form. "Mug" costs 9.50 EUR and has a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5

  @REQ-01
  Scenario: Review the cart at checkout
    Given a cart with 2 "Mug"
    When the shopper opens the checkout page
    Then the page shows "Mug", "9.50 EUR", quantity 2, line total "19.00 EUR", cart total "19.00 EUR"

  @REQ-02
  Scenario: Empty cart
    Given an empty cart
    When the shopper opens the checkout page
    Then the shop shows "Your cart is empty"
    And the shopper cannot place an order

  @REQ-03
  Scenario: Notice for made-up data
    Given a cart with 1 "Mug"
    When the shopper opens the checkout page
    Then the page shows "Enter made-up data only. ShopLite deletes orders after 30 days." above the delivery form

  @REQ-04
  Scenario: Delivery form fields
    Given a cart with 1 "Mug"
    When the shopper opens the checkout page
    Then the form asks for full name, street, city, postal code and country
    And each field is required

  @REQ-17
  Scenario: Checkout needs no sign-in
    Given a cart with 1 "Mug"
    When the shopper opens the checkout page
    Then the page shows "Mug", "9.50 EUR", quantity 1, line total "9.50 EUR", cart total "9.50 EUR"
