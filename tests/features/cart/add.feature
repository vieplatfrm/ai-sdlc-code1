Feature: Add to the cart from the product page
  The product page sends the form with the stored cart.
  "Mug" costs 9.50 EUR with a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5
    And the shop sells "Pan" at 20.00 EUR with stock 10

  @REQ-01
  Scenario: Add a product and open the cart
    Given the browser has the stored cart and shows the product page of "Mug"
    When the shopper adds the product with quantity "3"
    Then the browser opens the cart page
    And the page shows "Mug" with quantity 3
    And the stored cart of the browser has 3 "Mug"

  @REQ-02
  Scenario: Add a product that is in the cart
    Given the stored cart has 2 "Mug"
    And the browser has the stored cart and shows the product page of "Mug"
    When the shopper adds the product with quantity "1"
    Then the browser opens the cart page
    And the page shows "Mug" with quantity 3

  @REQ-08 @REQ-14 @REQ-15
  Scenario Outline: A rejected add stays on the product page
    Given the stored cart has 4 "Mug"
    And the browser has the stored cart and shows the product page of "Mug"
    When the shopper adds the product with quantity "<quantity>"
    Then the page shows the message "<message>"
    And the browser stays on the product page
    And the focus is on the message
    And the stored cart of the browser has 4 "Mug"

    Examples:
      | quantity | message                           |
      | 2        | Only 5 available                  |
      | 0        | Enter a whole number of 1 or more |

  @REQ-19
  Scenario Outline: A failed add keeps the stored cart
    Given the stored cart has 2 "Mug"
    And the browser has the stored cart and shows the product page of "Mug"
    And <failure>
    When the shopper adds the product with quantity "1"
    Then the page shows the message "Cart not changed. Try again"
    And the browser stays on the product page
    And the stored cart of the browser has 2 "Mug"

    Examples:
      | failure                    |
      | the data source now fails  |
      | the browser has no network |

  @REQ-21
  Scenario: Two tabs add different products
    Given the browser has the stored cart and shows the product page of "Mug"
    And a second tab shows the product page of "Pan"
    When the shopper adds the product with quantity "1"
    Then the browser opens the cart page
    When the shopper adds the product in the second tab
    Then the stored cart of the browser has 1 "Mug"
    And the stored cart of the browser has 1 "Pan"
    And the page shows "Pan" with quantity 1

  @REQ-01
  Scenario: A hostile product name does not run as a script
    Given the shop sells "<img src=x onerror=alert(1)>" at 1.00 EUR with stock 9
    And the browser has the stored cart and shows the product page of "<img src=x onerror=alert(1)>"
    When the shopper adds the product with quantity "1"
    Then the page shows "<img src=x onerror=alert(1)>" with quantity 1
    And no script of the name ran

  @REQ-15
  Scenario Outline: The product page with a reject is accessible
    Given the stored cart has 5 "Mug"
    And the browser has the stored cart and shows the product page of "Mug"
    And the browser is <width> pixels wide
    Then the axe check shows 0 WCAG 2.2 AA errors
    When the shopper adds the product with quantity "1"
    Then the page shows the message "Only 5 available"
    And the axe check shows 0 WCAG 2.2 AA errors
    And the page has no horizontal scroll

    Examples:
      | width |
      | 360   |
      | 1280  |
